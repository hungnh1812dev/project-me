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

/**
 * Contract guard for `GET /content-types` (the controller wraps these views
 * in `{ data }`). Frontends read these keys; removing or renaming one is a
 * breaking change. Adding a key is allowed: extend the lists on purpose.
 */
const CONTENT_TYPE_KEYS = ['displayName', 'draftAndPublish', 'fields', 'kind', 'slug'];
const FIELD_KEYS = [
  'component',
  'conditionKind',
  'path',
  'repeatable',
  'rootScalar',
  'sensitive',
  'system',
  'type',
];

const PROFILE = {
  slug: 'profile',
  displayName: 'Profile',
  kind: 'single',
  draftAndPublish: false,
  fields: [
    { name: 'email', type: 'string' },
    { name: 'level', type: 'enumeration', options: ['low', 'high'] },
    { name: 'opensAt', type: 'time', default: '08:30' },
    { name: 'cover', type: 'media', allowedKinds: ['image'] },
    { name: 'banner', type: 'media' },
    { name: 'size', type: 'integer', unsigned: true, required: true },
    { name: 'rank', type: 'integer', unsigned: false, required: false },
    { name: 'phone', type: 'string', width: '1/2', displayName: 'Phone number' },
    {
      name: 'experience',
      type: 'component',
      component: 'experience',
      repeatable: true,
      titleField: 'company',
      subtitleField: 'role',
      fields: [
        { name: 'company', type: 'string' },
        { name: 'role', type: 'string' },
      ],
    },
  ],
} as const;

const registry = ContentTypeRegistry.fromDefinitions([PROFILE]);
const view = contentTypeView(
  registry.resolve(PROFILE.slug),
  new SubjectCatalog(registry),
  recordReadAccess(reviewerActor(1, 1, systemRole('reviewer')), FieldSelection.ALL),
  VOCABULARY,
);

describe('GET /content-types contract', () => {
  it('adds options on an enumeration field only', () => {
    const level = view.fields.find((f) => f.path === 'level')!;
    expect(Object.keys(level).sort()).toEqual([...FIELD_KEYS, 'options', 'width'].sort());
    expect(level).toMatchObject({ options: ['low', 'high'] });
  });

  it('adds required and unsigned only where the schema sets them to true', () => {
    const size = view.fields.find((f) => f.path === 'size')!;
    expect(Object.keys(size).sort()).toEqual(
      [...FIELD_KEYS, 'required', 'unsigned', 'width'].sort(),
    );
    expect(size).toMatchObject({ required: true, unsigned: true });
    const rank = view.fields.find((f) => f.path === 'rank')!;
    expect(Object.keys(rank).sort()).toEqual([...FIELD_KEYS, 'width'].sort());
  });

  it('adds allowedKinds on a media field that sets it and on nothing else (MU-10)', () => {
    const cover = view.fields.find((f) => f.path === 'cover')!;
    expect(Object.keys(cover).sort()).toEqual([...FIELD_KEYS, 'allowedKinds', 'width'].sort());
    expect(cover).toMatchObject({ allowedKinds: ['image'] });
    const banner = view.fields.find((f) => f.path === 'banner')!;
    expect(banner).not.toHaveProperty('allowedKinds');
  });

  it('adds default in the API value form only on a field that sets one', () => {
    const opensAt = view.fields.find((f) => f.path === 'opensAt')!;
    expect(Object.keys(opensAt).sort()).toEqual([...FIELD_KEYS, 'default', 'width'].sort());
    expect(opensAt).toMatchObject({ default: '08:30:00' });
    const email = view.fields.find((f) => f.path === 'email')!;
    expect(email).not.toHaveProperty('default');
  });

  it('adds displayName and width on content fields and nothing else', () => {
    const phone = view.fields.find((f) => f.path === 'phone')!;
    expect(Object.keys(phone).sort()).toEqual([...FIELD_KEYS, 'displayName', 'width'].sort());
  });

  it('adds titleField and subtitleField on a component that sets them and on nothing else (CM-14)', () => {
    const experience = view.fields.find((f) => f.path === 'experience')!;
    expect(Object.keys(experience).sort()).toEqual(
      [...FIELD_KEYS, 'subtitleField', 'titleField'].sort(),
    );
    expect(experience).toMatchObject({ titleField: 'company', subtitleField: 'role' });
    const company = view.fields.find((f) => f.path === 'experience.company')!;
    expect(company).not.toHaveProperty('titleField');
    expect(company).not.toHaveProperty('subtitleField');
  });

  it('keeps the keys of a content type', () => {
    expect(Object.keys(view).sort()).toEqual(CONTENT_TYPE_KEYS);
  });

  it('keeps the same keys on content fields and system fields', () => {
    const content = view.fields.find((f) => !f.system);
    const system = view.fields.find((f) => f.system);
    expect(content).toBeDefined();
    expect(system).toBeDefined();
    expect(Object.keys(content!).sort()).toEqual([...FIELD_KEYS, 'width'].sort());
    expect(Object.keys(system!).sort()).toEqual(FIELD_KEYS);
  });
});
