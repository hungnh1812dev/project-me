import { testCatalog } from '../../../../../test/fixtures/Access.fixture';
import { ContentTypeRegistry } from '../../../content-engine';
import { ACCESS_ERROR_CODES } from '../Access.constants';
import { SubjectCatalog } from '../SubjectCatalog.rules';
import { validatePermissionSet } from './PermissionSet.rules';

const catalog = testCatalog();
const own = { all: [{ field: 'createdBy', op: 'eq', value: '$actor.id' }] };

function issuesOf(input: unknown) {
  const result = validatePermissionSet(input, catalog);
  if (result.ok) throw new Error('expected the set to be rejected');
  return result.issues;
}

describe('validatePermissionSet', () => {
  it('accepts a valid set and normalises missing lists to null', () => {
    const result = validatePermissionSet(
      [
        { subject: '*', action: 'read' },
        {
          subject: 'article',
          action: 'read',
          readableFields: ['title', 'reference.phone'],
        },
        {
          subject: 'article',
          action: 'update',
          writableFields: ['title'],
          conditions: {
            all: [
              { field: 'createdBy', op: 'eq', value: '$actor.id' },
              { field: 'title', op: 'ne', value: 'locked' },
            ],
          },
        },
        { subject: '*', action: 'delete', conditions: own },
        { subject: 'backups', action: 'read' },
      ],
      catalog,
    );
    expect(result.ok && result.value[0]).toEqual({
      subject: '*',
      action: 'read',
      readableFields: null,
      writableFields: null,
      conditions: null,
    });
  });

  it.each([
    ['subject', { subject: 'x'.repeat(301), action: 'read' }],
    ['action', { subject: 'article', action: 'x'.repeat(301) }],
    ['a field path', { subject: 'article', action: 'read', readableFields: ['x'.repeat(301)] }],
    [
      'a condition field',
      {
        subject: 'article',
        action: 'read',
        conditions: { all: [{ field: 'x'.repeat(301), op: 'eq', value: 1 }] },
      },
    ],
  ])('refuses %s over 300 characters without repeating it', (_name, row) => {
    const issues = issuesOf([row]);
    expect(issues.length).toBeGreaterThan(0);
    expect(JSON.stringify(issues)).not.toContain('xxx');
  });

  it.each([
    [
      'unknown subject',
      [{ subject: 'nope', action: 'read' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_SUBJECT,
      [0, 'subject'],
    ],
    [
      'not an array',
      { subject: '*', action: 'read' },
      ACCESS_ERROR_CODES.PERMISSION_INVALID_SUBJECT,
      [],
    ],
    [
      'extra keys',
      [{ subject: '*', action: 'read', sql: 'x' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_SUBJECT,
      [0],
    ],
    [
      'unknown action',
      [{ subject: '*', action: 'admin' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
      [0, 'action'],
    ],
    [
      'prototype action',
      [{ subject: '*', action: 'toString' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
      [0, 'action'],
    ],
    [
      'action invalid on a system subject',
      [{ subject: 'backups', action: 'delete' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
      [0, 'action'],
    ],
    [
      'fields on *',
      [{ subject: '*', action: 'read', readableFields: ['title'] }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'readableFields'],
    ],
    [
      'fields on a system subject',
      [{ subject: 'media', action: 'update', writableFields: ['alt'] }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'writableFields'],
    ],
    [
      'readable list on update',
      [{ subject: 'article', action: 'update', readableFields: ['title'] }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'readableFields'],
    ],
    [
      'writable list on read',
      [{ subject: 'article', action: 'read', writableFields: ['title'] }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'writableFields'],
    ],
    [
      'unknown field',
      [{ subject: 'article', action: 'read', readableFields: ['nope'] }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'readableFields', 0],
    ],
    [
      'duplicate field',
      [
        {
          subject: 'article',
          action: 'read',
          readableFields: ['title', 'title'],
        },
      ],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'readableFields', 1],
    ],
    [
      'non-list fields',
      [{ subject: 'article', action: 'read', readableFields: 'title' }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_FIELDS,
      [0, 'readableFields'],
    ],
    [
      'conditions on a system subject',
      [{ subject: 'accounts', action: 'read', conditions: own }],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
      [0, 'conditions'],
    ],
    [
      'bad operator',
      [
        {
          subject: 'article',
          action: 'read',
          conditions: { all: [{ field: 'title', op: 'like', value: '%' }] },
        },
      ],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
      [0, 'conditions', 'all', 0, 'op'],
    ],
    [
      'bad variable',
      [
        {
          subject: 'article',
          action: 'read',
          conditions: {
            all: [{ field: 'priority', op: 'eq', value: '$actor.secret' }],
          },
        },
      ],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
      [0, 'conditions', 'all', 0, 'value'],
    ],
    [
      'content field on *',
      [
        {
          subject: '*',
          action: 'read',
          conditions: { all: [{ field: 'title', op: 'eq', value: 'x' }] },
        },
      ],
      ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
      [0, 'conditions', 'all', 0, 'field'],
    ],
  ])('rejects %s', (_label, input, code, path) => {
    expect(issuesOf(input).map((found) => ({ code: found.code, path: found.path }))).toContainEqual(
      { code, path },
    );
  });

  it('rejects conditions on create rows (T21)', () => {
    expect(issuesOf([{ subject: 'article', action: 'create', conditions: own }])).toEqual([
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
        path: [0, 'conditions'],
      }),
    ]);
  });

  it('conditions may only use fields the set makes readable', () => {
    const conditions = { all: [{ field: 'priority', op: 'eq', value: 1 }] };
    expect(
      issuesOf([
        { subject: 'article', action: 'read', readableFields: ['title'] },
        { subject: 'article', action: 'update', conditions },
      ]),
    ).toContainEqual(expect.objectContaining({ path: [1, 'conditions', 'all', 0, 'field'] }));
    // No read row at all: nothing readable either.
    expect(issuesOf([{ subject: 'article', action: 'update', conditions }]).length).toBe(1);
    // A * read row with all fields makes them readable.
    expect(
      validatePermissionSet(
        [
          { subject: '*', action: 'read' },
          { subject: 'article', action: 'update', conditions },
        ],
        catalog,
      ).ok,
    ).toBe(true);
  });

  it('reports every issue, not only the first', () => {
    expect(
      issuesOf([
        { subject: 'nope', action: 'read' },
        { subject: '*', action: 'nope' },
      ]),
    ).toHaveLength(2);
  });
});

describe('validatePermissionSet for the reviewer role', () => {
  const REVIEWER = 'reviewer';

  function reviewerIssues(input: unknown) {
    const result = validatePermissionSet(input, catalog, REVIEWER);
    return result.ok ? [] : result.issues;
  }

  it('accepts read on content, media, roles, accounts, backups and activity_stats, and an empty set', () => {
    const rows = ['*', 'article', 'media', 'roles', 'accounts', 'backups', 'activity_stats'].map(
      (subject) => ({ subject, action: 'read' }),
    );
    expect(validatePermissionSet(rows, catalog, REVIEWER).ok).toBe(true);
    expect(validatePermissionSet([], catalog, REVIEWER).ok).toBe(true);
  });

  it.each(['create', 'update', 'delete', 'publish'])('refuses %s with the path', (action) => {
    expect(reviewerIssues([{ subject: 'article', action }])).toEqual([
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
        path: [0, 'action'],
      }),
    ]);
  });

  it('refuses audit_logs as an unknown subject for any role (SA-1)', () => {
    const result = validatePermissionSet(
      [{ subject: 'audit_logs', action: 'read' }],
      catalog,
      'editor',
    );
    expect(!result.ok && result.issues[0]).toEqual(
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_SUBJECT,
        path: [0, 'subject'],
      }),
    );
  });

  it.each(['api_tokens', 'audit_logs', 'reviewer_settings'])('refuses subject %s', (subject) => {
    expect(reviewerIssues([{ subject, action: 'read' }])).toEqual([
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_SUBJECT,
        path: [0, 'subject'],
      }),
    ]);
  });

  it.each([REVIEWER, 'guest', 'editor'])('refuses backups:update for role %s', (role) => {
    const result = validatePermissionSet([{ subject: 'backups', action: 'update' }], catalog, role);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues[0]).toEqual(
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
        path: [0, 'action'],
      }),
    );
  });

  it.each(
    [REVIEWER, 'guest', 'editor', 'admin'].flatMap((role) =>
      ['create', 'update', 'delete', 'publish', 'unpublish'].map((action) => [role, action]),
    ),
  )('role %s: refuses activity_stats:%s, a subject that is only read (SA-18)', (role, action) => {
    const result = validatePermissionSet([{ subject: 'activity_stats', action }], catalog, role);
    expect(!result.ok && result.issues[0]).toEqual(
      expect.objectContaining({
        code: ACCESS_ERROR_CODES.PERMISSION_INVALID_ACTION,
        path: [0, 'action'],
      }),
    );
  });

  it('leaves other roles unlimited', () => {
    expect(
      validatePermissionSet([{ subject: 'api_tokens', action: 'read' }], catalog, 'guest').ok,
    ).toBe(true);
  });
});

describe('validatePermissionSet conditions of masked roles (SPEC D2)', () => {
  const contact = {
    slug: 'contact',
    displayName: 'Contact',
    kind: 'collection',
    draftAndPublish: false,
    fields: [
      { name: 'name', type: 'string' },
      { name: 'phone', type: 'string', sensitive: true },
    ],
  } as const;
  const contactCatalog = new SubjectCatalog(ContentTypeRegistry.fromDefinitions([contact]));
  const onPhone = { all: [{ field: 'phone', op: 'eq', value: '1' }] };
  const onName = { all: [{ field: 'name', op: 'eq', value: 'a' }] };

  function resultOf(rows: unknown, roleSlug?: string) {
    return validatePermissionSet(rows, contactCatalog, roleSlug);
  }

  it.each(['reviewer', 'guest', 'public'])(
    'refuses a condition on a sensitive field no read row names for %s',
    (role) => {
      const result = resultOf([{ subject: 'contact', action: 'read', conditions: onPhone }], role);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.issues).toEqual([
        expect.objectContaining({
          code: ACCESS_ERROR_CODES.PERMISSION_INVALID_CONDITION,
          path: [0, 'conditions', 'all', 0, 'field'],
        }),
      ]);
    },
  );

  it.each(['reviewer', 'guest', 'public'])(
    'accepts it when a read row names the field for %s',
    (role) => {
      const rows = [
        { subject: 'contact', action: 'read', conditions: onPhone, readableFields: ['phone'] },
      ];
      expect(resultOf(rows, role).ok).toBe(true);
    },
  );

  it('accepts a condition on a non-sensitive or system field', () => {
    const rows = [
      { subject: 'contact', action: 'read', conditions: onName },
      { subject: 'contact', action: 'read', conditions: own },
    ];
    expect(resultOf(rows, 'reviewer').ok).toBe(true);
  });

  it.each([undefined, 'editor'])('keeps the same rows valid for role %s', (role) => {
    const rows = [{ subject: 'contact', action: 'read', conditions: onPhone }];
    expect(resultOf(rows, role).ok).toBe(true);
  });
});
