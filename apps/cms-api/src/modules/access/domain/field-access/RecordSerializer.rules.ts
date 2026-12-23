import {
  fieldTypeOf,
  type ComponentNode,
  type ComponentTrees,
  type ContentDocument,
  type FieldDefinition,
  type FieldValues,
  type RegisteredContentType,
  type TableNode,
} from '../../../content-engine';
import {
  MASK_SENTINEL,
  MASKED_FIELDS_KEY,
  RECORD_SYSTEM_FIELDS,
  type RecordSystemField,
} from '../Access.constants';
import type { FieldSelection } from '../policy/PolicyEvaluator.rules';
import { joinFieldPath } from './FieldPaths.rules';
import type { RecordReadAccess } from './RecordReadAccess.rules';

declare const serializedBrand: unique symbol;

export interface SerializedComponent {
  componentUid: string;
  values: FieldValues;
  components: SerializedComponents;
}

/** A masked component is `null`; a readable one is its item list. */
export type SerializedComponents = Record<string, SerializedComponent[] | null>;

/**
 * A record as an actor may see it. System fields the actor may not see
 * (`createdBy` / `updatedBy` for anonymous and reviewer actors) are
 * omitted, not masked: they are not content fields, so they are not listed
 * in `_maskedFields` either. The brand means only `RecordSerializer`
 * can produce one: response types of document endpoints must use
 * it, so a raw `ContentDocument` cannot be returned by mistake.
 */
export type SerializedRecord = Partial<Pick<ContentDocument, RecordSystemField>> & {
  values: FieldValues;
  components: SerializedComponents;
  [MASKED_FIELDS_KEY]: string[];
  readonly [serializedBrand]: true;
};

/**
 * A list row: the same as `SerializedRecord` but without `components`
 * (SPEC D3 masks and `_maskedFields` count only the root fields). Built by
 * `RecordSerializer.serializeRow` only.
 */
export type SerializedRowRecord = Omit<SerializedRecord, 'components'>;

/** SPEC §6: `"***"` for string/text/richtext, `null` for every other type and components. */
export function maskValueFor(field: FieldDefinition): typeof MASK_SENTINEL | null {
  return fieldTypeOf(field.type)?.maskedValue === 'sentinel' ? MASK_SENTINEL : null;
}

/**
 * The masked paths of a type for a selection, in definition order. A fully
 * masked component is listed once by its own path (its sub-fields are not
 * listed); a partly readable component lists its masked sub-fields. Paths
 * have no item index: field permissions are the same for every item.
 */
export function maskedFieldPaths(
  table: TableNode,
  readable: FieldSelection,
  prefix = '',
  withComponents = true,
): string[] {
  const paths: string[] = [];
  for (const column of table.plan.columns) {
    const path = joinFieldPath(prefix, column.field.name);
    if (!readable.allows(path)) paths.push(path);
  }
  if (!withComponents) return paths;
  for (const { field, table: child } of table.components) {
    const path = joinFieldPath(prefix, field.name);
    if (!readable.reaches(path)) paths.push(path);
    else paths.push(...maskedFieldPaths(child, readable, path));
  }
  return paths;
}

/**
 * The one path from a loaded record to a response body (SPEC D3): list,
 * detail, 409 conflict, bulk conflicts, audit metadata views and error
 * details all go through `serialize`. An architecture test
 * (`RecordSerializer.architecture.spec.ts`) enforces it.
 *
 * Output is built from the definition, never by copying the record: a
 * masked field gets its mask value even if the record carries a raw value
 * (e.g. it was loaded without the projection), and keys the definition does
 * not have are never copied. Build the access with `recordReadAccess()`.
 */
export class RecordSerializer {
  constructor(private readonly type: RegisteredContentType) {}

  serialize(record: ContentDocument, access: RecordReadAccess): SerializedRecord {
    const { root } = this.type;
    const { fields } = access;
    const tree = serializeTree(root, record.values, record.components, fields, '');
    return {
      ...systemFieldsOf(record, access),
      ...tree,
      [MASKED_FIELDS_KEY]: maskedFieldPaths(root, fields),
    } as SerializedRecord;
  }

  serializeMany(records: readonly ContentDocument[], access: RecordReadAccess): SerializedRecord[] {
    return records.map((record) => this.serialize(record, access));
  }

  /**
   * A list row (REST list, SPEC D3): root values and system fields only. The
   * record's components are not read, so the row has no `components` key and
   * no component path in `_maskedFields`.
   */
  serializeRow(record: ContentDocument, access: RecordReadAccess): SerializedRowRecord {
    const { root } = this.type;
    const { fields } = access;
    return {
      ...systemFieldsOf(record, access),
      values: serializeValues(root, record.values, fields, ''),
      [MASKED_FIELDS_KEY]: maskedFieldPaths(root, fields, '', false),
    } as SerializedRowRecord;
  }

  serializeRowMany(
    records: readonly ContentDocument[],
    access: RecordReadAccess,
  ): SerializedRowRecord[] {
    return records.map((record) => this.serializeRow(record, access));
  }
}

function systemFieldsOf(
  record: ContentDocument,
  access: RecordReadAccess,
): Partial<Pick<ContentDocument, RecordSystemField>> {
  return Object.fromEntries(
    RECORD_SYSTEM_FIELDS.filter((key) => access.systemFields.has(key)).map((key) => [
      key,
      record[key],
    ]),
  );
}

function serializeValues(
  table: TableNode,
  values: FieldValues,
  readable: FieldSelection,
  prefix: string,
): FieldValues {
  const outValues: FieldValues = {};
  for (const column of table.plan.columns) {
    const { field } = column;
    const path = joinFieldPath(prefix, field.name);
    outValues[field.name] = readable.allows(path)
      ? (values[field.name] ?? null)
      : maskValueFor(field);
  }
  return outValues;
}

function serializeTree(
  table: TableNode,
  values: FieldValues,
  components: ComponentTrees,
  readable: FieldSelection,
  prefix: string,
): Pick<SerializedComponent, 'values' | 'components'> {
  const outValues = serializeValues(table, values, readable, prefix);
  const outComponents: SerializedComponents = {};
  for (const { field, table: child } of table.components) {
    const path = joinFieldPath(prefix, field.name);
    outComponents[field.name] = readable.reaches(path)
      ? (components[field.name] ?? []).map((node) => serializeNode(child, node, readable, path))
      : null;
  }
  return { values: outValues, components: outComponents };
}

function serializeNode(
  table: TableNode,
  node: ComponentNode,
  readable: FieldSelection,
  path: string,
): SerializedComponent {
  return {
    componentUid: node.componentUid,
    ...serializeTree(table, node.values, node.components, readable, path),
  };
}
