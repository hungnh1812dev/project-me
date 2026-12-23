import { customRole, grant, systemRole } from '../../../../../test/fixtures/Access.fixture';
import { PermissionAction } from '../../../../generated/prisma/client';
import { ContentTypeRegistry, type ContentTypeDefinition } from '../../../content-engine';
import { accountActor, anonymousActor, apiTokenActor, reviewerActor } from '../ActorContext.entity';
import { nonSensitiveFieldList } from '../field-access/FieldPaths.rules';
import { SubjectCatalog } from '../SubjectCatalog.rules';
import { REVIEWER_ROLE_SLUG } from '../SystemRoles.entity';
import { PolicyEvaluator } from './PolicyEvaluator.rules';

const { read } = PermissionAction;

const CONTACT: ContentTypeDefinition = {
  slug: 'contact',
  displayName: 'Contact',
  kind: 'single',
  draftAndPublish: true,
  fields: [
    { name: 'name', type: 'string' },
    { name: 'phone', type: 'string', sensitive: true },
    {
      name: 'referees',
      type: 'component',
      component: 'referees',
      repeatable: true,
      fields: [
        { name: 'name', type: 'string' },
        { name: 'phone', type: 'string', sensitive: true },
      ],
    },
    {
      name: 'jobs',
      type: 'component',
      component: 'jobs',
      repeatable: true,
      fields: [{ name: 'title', type: 'string' }],
    },
  ],
};

const PLAIN: ContentTypeDefinition = {
  slug: 'plain',
  displayName: 'Plain',
  kind: 'collection',
  draftAndPublish: false,
  fields: [{ name: 'text', type: 'text' }],
};

const evaluator = new PolicyEvaluator(
  new SubjectCatalog(ContentTypeRegistry.fromDefinitions([CONTACT, PLAIN])),
);

const EXPECTED_VISIBLE = ['name', 'referees.name', 'jobs'];

function readableOf(actor: Parameters<typeof evaluator.fieldsFor>[0]) {
  return evaluator.fieldsFor(actor, CONTACT.slug).readable;
}

describe('nonSensitiveFieldList', () => {
  it('lists every field but the sensitive ones, splitting a component that holds one', () => {
    expect(nonSensitiveFieldList(CONTACT)).toEqual(EXPECTED_VISIBLE);
  });

  it('is null when the type has no sensitive field', () => {
    expect(nonSensitiveFieldList(PLAIN)).toBeNull();
  });
});

describe('sensitive fields and the wildcard grant (SPEC D2)', () => {
  it.each([
    ['anonymous (public role)', anonymousActor(systemRole('public'))],
    ['guest', accountActor(1, systemRole('guest'))],
    ['reviewer', reviewerActor(1, 2, systemRole('reviewer', [grant('*', read)]))],
  ])('masks them for %s', (_label, actor) => {
    const readable = readableOf(actor);
    expect(readable.allows('name')).toBe(true);
    expect(readable.allows('referees.name')).toBe(true);
    expect(readable.allows('jobs.title')).toBe(true);
    expect(readable.allows('phone')).toBe(false);
    expect(readable.allows('referees.phone')).toBe(false);
    expect(readable.reaches('referees')).toBe(true);
  });

  it('keeps a type without sensitive fields fully readable', () => {
    const anonymous = anonymousActor(systemRole('public'));
    expect(evaluator.fieldsFor(anonymous, PLAIN.slug).readable.isUnrestricted).toBe(true);
  });

  it('leaves editor and owner unrestricted', () => {
    expect(readableOf(accountActor(1, systemRole('editor'))).allows('phone')).toBe(true);
    expect(readableOf(accountActor(1, systemRole('owner'))).allows('phone')).toBe(true);
  });

  it('lets a type-specific grant of the public role unmask a field', () => {
    const role = systemRole('public', [
      grant('*', read),
      grant(CONTACT.slug, read, { readableFields: ['name', 'phone'] }),
    ]);
    const readable = readableOf(anonymousActor(role));
    expect(readable.allows('phone')).toBe(true);
    expect(readable.allows('referees.name')).toBe(false);
  });

  it.each([
    [
      'anonymous (public role)',
      (role: ReturnType<typeof systemRole>) => anonymousActor(role),
      'public',
    ],
    ['guest', (role: ReturnType<typeof systemRole>) => accountActor(1, role), 'guest'],
    ['reviewer', (role: ReturnType<typeof systemRole>) => reviewerActor(1, 2, role), 'reviewer'],
  ] as const)(
    'masks a type-specific row without a field list for %s',
    (_label, makeActor, slug) => {
      const readable = readableOf(makeActor(systemRole(slug, [grant(CONTACT.slug, read)])));
      expect(readable.isUnrestricted).toBe(false);
      expect(readable.allows('name')).toBe(true);
      expect(readable.allows('phone')).toBe(false);
      expect(readable.allows('referees.phone')).toBe(false);
      expect(readable.allows('referees.name')).toBe(true);
    },
  );

  it('keeps phone readable when a row names it next to a null row', () => {
    const role = systemRole('reviewer', [
      grant(CONTACT.slug, read),
      grant(CONTACT.slug, read, { readableFields: ['phone'] }),
    ]);
    const readable = readableOf(reviewerActor(1, 2, role));
    expect(readable.allows('phone')).toBe(true);
    expect(readable.allows('referees.phone')).toBe(false);
  });

  it('lets a row naming the component unmask its sensitive child', () => {
    const role = systemRole('reviewer', [
      grant(CONTACT.slug, read, { readableFields: ['referees'] }),
    ]);
    expect(readableOf(reviewerActor(1, 2, role)).allows('referees.phone')).toBe(true);
  });

  it('does not apply to a custom role that happens to be called like a masked one', () => {
    const role = {
      ...customRole(15, [grant('*', read)]),
      slug: REVIEWER_ROLE_SLUG,
    };
    expect(readableOf(accountActor(1, role)).allows('phone')).toBe(true);
  });

  it('leaves API token scopes unchanged', () => {
    const actor = apiTokenActor(1, 1, systemRole('editor'), {
      permissions: [{ subject: CONTACT.slug, action: read }],
    });
    expect(readableOf(actor).allows('phone')).toBe(true);
  });

  describe('row conditions on a sensitive field', () => {
    const onPhone = { all: [{ field: 'phone', op: 'eq', value: '1' }] };
    const onName = { all: [{ field: 'name', op: 'eq', value: 'a' }] };
    const filterOf = (actor: Parameters<typeof evaluator.rowFilter>[0]) =>
      evaluator.rowFilter(actor, read, CONTACT.slug);

    it('grants nothing for a stored row comparing a field the role cannot read', () => {
      const role = systemRole('reviewer', [grant(CONTACT.slug, read, { conditions: onPhone })]);
      expect(filterOf(reviewerActor(1, 2, role))).toEqual({ allowed: false });
    });

    it('drops only that row when another row is valid', () => {
      const role = systemRole('reviewer', [
        grant(CONTACT.slug, read, { conditions: onPhone }),
        grant(CONTACT.slug, read, { conditions: onName }),
      ]);
      expect(filterOf(reviewerActor(1, 2, role)).allowed).toBe(true);
    });

    it('compiles when the field is named', () => {
      const role = systemRole('reviewer', [
        grant(CONTACT.slug, read, { conditions: onPhone, readableFields: ['name', 'phone'] }),
      ]);
      expect(filterOf(reviewerActor(1, 2, role)).allowed).toBe(true);
    });

    it('compiles for an editor', () => {
      const role = systemRole('editor', [grant(CONTACT.slug, read, { conditions: onPhone })]);
      expect(filterOf(accountActor(1, role)).allowed).toBe(true);
    });
  });
});
