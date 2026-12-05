import { systemRole } from '../../../../test/fixtures/Access.fixture';
import {
  CONDITION_SYSTEM_FIELDS,
  FieldSelection,
  joinFieldPath,
  recordReadAccess,
  reviewerActor,
  SubjectCatalog,
} from '../../access';
import {
  ContentTypeRegistry,
  DEFAULT_FIELD_WIDTH,
  normalizedDefaultOf,
} from '../../content-engine';
import { contentTypeView, type ViewVocabulary } from './ContentTypeView.rules';

const VOCABULARY: ViewVocabulary = {
  systemConditionFields: CONDITION_SYSTEM_FIELDS,
  joinFieldPath,
  defaultFieldWidth: DEFAULT_FIELD_WIDTH,
  normalizedDefaultOf,
};

const PROFILE = {
  slug: 'profile',
  displayName: 'Profile',
  kind: 'single',
  draftAndPublish: false,
  fields: [
    { name: 'email', type: 'string', sensitive: true },
    {
      name: 'experience',
      type: 'component',
      component: 'experience',
      repeatable: true,
      titleField: 'company',
      fields: [
        { name: 'company', type: 'string' },
        {
          name: 'role',
          type: 'component',
          component: 'role',
          repeatable: true,
          fields: [{ name: 'teamSize', type: 'integer', width: '1/3', displayName: 'Team size' }],
        },
      ],
    },
  ],
} as const;

const registry = ContentTypeRegistry.fromDefinitions([PROFILE]);
const catalog = new SubjectCatalog(registry);
const type = registry.resolve(PROFILE.slug);

describe('contentTypeView (T17b)', () => {
  it('lists nested paths depth-first with repeatable and sensitive flags', () => {
    const view = contentTypeView(
      type,
      catalog,
      recordReadAccess(reviewerActor(1, 1, systemRole('reviewer')), FieldSelection.ALL),
      VOCABULARY,
    );
    expect(view).toMatchObject({
      slug: 'profile',
      displayName: 'Profile',
      kind: 'single',
      draftAndPublish: false,
    });
    expect(view.fields.map((f) => [f.path, f.repeatable, f.sensitive, f.system])).toEqual([
      ['email', false, true, false],
      ['experience', true, false, false],
      ['experience.company', false, false, false],
      ['experience.role', true, false, false],
      ['experience.role.teamSize', false, false, false],
      // reviewers never see createdBy / updatedBy (T16)
      ['documentId', false, false, true],
    ]);
  });

  it('reports width (schema value or default) on scalars and displayName only when set', () => {
    const view = contentTypeView(
      type,
      catalog,
      recordReadAccess(reviewerActor(1, 1, systemRole('reviewer')), FieldSelection.ALL),
      VOCABULARY,
    );
    const byPath = (path: string) => view.fields.find((f) => f.path === path)!;
    expect(byPath('email')).toMatchObject({ width: 'full' });
    expect(byPath('email')).not.toHaveProperty('displayName');
    expect(byPath('experience.role.teamSize')).toMatchObject({
      width: '1/3',
      displayName: 'Team size',
    });
    expect(byPath('experience')).not.toHaveProperty('width');
    expect(byPath('documentId')).not.toHaveProperty('width');
  });

  it('carries an item title key only when the schema sets it (CM-14)', () => {
    const view = contentTypeView(
      type,
      catalog,
      recordReadAccess(reviewerActor(1, 1, systemRole('reviewer')), FieldSelection.ALL),
      VOCABULARY,
    );
    const byPath = (path: string) => view.fields.find((f) => f.path === path)!;
    expect(byPath('experience')).toMatchObject({ titleField: 'company' });
    expect(byPath('experience')).not.toHaveProperty('subtitleField');
    expect(byPath('experience.role')).not.toHaveProperty('titleField');
    expect(byPath('email')).not.toHaveProperty('titleField');
  });

  it('reports allowedKinds on a media field only when the schema sets it (MU-10)', () => {
    const gallery = ContentTypeRegistry.fromDefinitions([
      {
        slug: 'gallery',
        displayName: 'Gallery',
        kind: 'single',
        draftAndPublish: false,
        fields: [
          { name: 'cover', type: 'media', allowedKinds: ['image', 'pdf'] },
          { name: 'free', type: 'media' },
        ],
      },
    ]);
    const view = contentTypeView(
      gallery.resolve('gallery'),
      new SubjectCatalog(gallery),
      recordReadAccess(reviewerActor(1, 1, systemRole('reviewer')), FieldSelection.ALL),
      VOCABULARY,
    );
    const byPath = (path: string) => view.fields.find((f) => f.path === path)!;
    expect(byPath('cover')).toMatchObject({ allowedKinds: ['image', 'pdf'] });
    expect(byPath('free')).not.toHaveProperty('allowedKinds');
  });

  it('keeps a component that is only partly visible, without its other fields', () => {
    const view = contentTypeView(
      type,
      catalog,
      {
        fields: FieldSelection.of(['experience.role.teamSize']),
        systemFields: new Set(),
      },
      VOCABULARY,
    );
    expect(view.fields.map((f) => f.path)).toEqual([
      'experience',
      'experience.role',
      'experience.role.teamSize',
    ]);
  });
});
