import { COMPONENT_FIELD_TYPE, type FieldTypeName } from '../rules/FieldTypes.registry';

/** Components nest at most this deep (canonical-values "Component depth"). */
export const MAX_COMPONENT_DEPTH = 3;

/** An import with more fields (all levels together) is refused: the editor renders every row, so a huge file would freeze the tab. */
export const MAX_IMPORT_FIELDS = 500;

/** An import nested deeper than this is refused; a little past the component depth so the rows still show the depth error, yet the recursive rows never run away. */
export const MAX_IMPORT_DEPTH = MAX_COMPONENT_DEPTH + 2;

export const FIELD_NAME_PREFIX = 'field';
export const COPY_SUFFIX = '_copy';

/** Keys of a field that may be absent; `heldKeys` lists the ones present. */
export type OptionalFieldKey =
  | 'displayName'
  | 'required'
  | 'sensitive'
  | 'width'
  | 'allowedKinds'
  | 'component'
  | 'repeatable'
  | 'titleField'
  | 'subtitleField'
  | 'unsigned'
  | 'options'
  | 'default';

export const ENUMERATION_FIELD_TYPE = 'enumeration' satisfies FieldTypeName;
export const MEDIA_FIELD_TYPE = 'media' satisfies FieldTypeName;

/** Types with no inputable fixed value (CM-11). */
export const TYPES_WITHOUT_DEFAULT: readonly string[] = ['media', COMPONENT_FIELD_TYPE];

/** A default survives a type change only inside this pair: both hold the same kind of text. */
export const TEXT_TYPES: readonly string[] = ['text', 'string'];

/** The types that may hold each key that is not free for every type (SB-8). A new typed key is one entry here. */
export const KEY_TYPE_RULES: Partial<Record<OptionalFieldKey, (type: string) => boolean>> = {
  component: (type) => type === COMPONENT_FIELD_TYPE,
  repeatable: (type) => type === COMPONENT_FIELD_TYPE,
  titleField: (type) => type === COMPONENT_FIELD_TYPE,
  subtitleField: (type) => type === COMPONENT_FIELD_TYPE,
  width: (type) => type !== COMPONENT_FIELD_TYPE,
  allowedKinds: (type) => type === MEDIA_FIELD_TYPE,
  unsigned: (type) => type === 'integer',
  options: (type) => type === ENUMERATION_FIELD_TYPE,
  default: (type) => !TYPES_WITHOUT_DEFAULT.includes(type),
};

export const isKeyAllowed = (key: OptionalFieldKey, type: string) =>
  KEY_TYPE_RULES[key]?.(type) ?? true;

export interface SchemaField {
  /** Stable client id; never exported. */
  id: string;
  name: string;
  type: string;
  displayName?: string;
  required?: boolean;
  sensitive?: boolean;
  width?: string;
  /** File kinds a media field accepts, as given; absent means every kind. */
  allowedKinds?: readonly string[];
  component?: string;
  repeatable?: boolean;
  /** `name` of the direct child that titles each item of a repeatable component (CM-14). */
  titleField?: string;
  subtitleField?: string;
  unsigned?: boolean;
  options?: readonly string[];
  /** Fixed starting value in API value form; kept as typed so the validator can report a wrong one (SB-9). */
  default?: unknown;
  /** Optional keys present on the field (an import's `required: false` stays exported). */
  heldKeys: readonly OptionalFieldKey[];
  /** Keys the builder has no control for, kept and exported unchanged (SB-3). */
  unknownKeys: Readonly<Record<string, unknown>>;
  /** Children; empty unless the field is a component. */
  fields: readonly SchemaField[];
}

export type OptionalTypeKey = 'displayName' | 'kind' | 'draftAndPublish' | 'linkOnly';

export interface SchemaTree {
  slug: string;
  displayName?: string;
  kind?: string;
  draftAndPublish?: boolean;
  /** Held as given; the builder has no control for it (CM-13). */
  linkOnly?: boolean;
  heldKeys: readonly OptionalTypeKey[];
  unknownKeys: Readonly<Record<string, unknown>>;
  fields: readonly SchemaField[];
  /** True after an edit; cleared by load, start and export (SB-13). */
  changedSinceSnapshot: boolean;
  /** Id of the field the last add created, for selection (SB-6). */
  lastAddedId: string | null;
  nextFieldNumber: number;
}

/** A field as imported, before ids are assigned. */
export interface ImportedField extends Omit<SchemaField, 'id' | 'fields'> {
  fields?: readonly ImportedField[];
}

export interface ImportedTree extends Omit<
  SchemaTree,
  'fields' | 'changedSinceSnapshot' | 'lastAddedId' | 'nextFieldNumber'
> {
  fields: readonly ImportedField[];
}

/** `null` is the root list; otherwise the id of the component that owns the list. */
export type ListOwnerId = string | null;

export type FieldKeyValue = unknown;

export type SchemaTreeAction =
  | { type: 'startNew' }
  | { type: 'load'; tree: ImportedTree }
  | { type: 'snapshotTaken' }
  | {
      type: 'setTypeKey';
      key: 'slug' | OptionalTypeKey;
      value: string | boolean | undefined;
    }
  | { type: 'addField'; parentId: ListOwnerId; index: number; fieldType: FieldTypeName }
  | { type: 'moveField'; fieldId: string; parentId: ListOwnerId; index: number }
  | { type: 'duplicateField'; fieldId: string }
  | { type: 'deleteField'; fieldId: string }
  | {
      type: 'setFieldKey';
      fieldId: string;
      key: 'name' | OptionalFieldKey;
      value: FieldKeyValue;
    }
  | { type: 'changeFieldType'; fieldId: string; fieldType: string }
  | { type: 'changeFieldVariant'; fieldId: string; variant: string };

/** SB-2 defaults. */
export function createNewSchemaTree(): SchemaTree {
  return {
    slug: '',
    displayName: '',
    kind: 'collection',
    draftAndPublish: true,
    heldKeys: ['displayName', 'kind', 'draftAndPublish'],
    unknownKeys: {},
    fields: [],
    changedSinceSnapshot: false,
    lastAddedId: null,
    nextFieldNumber: 1,
  };
}
