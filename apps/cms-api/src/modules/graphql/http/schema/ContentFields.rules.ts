import {
  GraphQLBoolean,
  GraphQLFloat,
  GraphQLID,
  GraphQLInt,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLString,
  type GraphQLFieldConfigMap,
  type GraphQLNullableOutputType,
  type GraphQLOutputType,
} from 'graphql';

import {
  RECORD_SYSTEM_FIELDS,
  type RecordSystemField,
  type SerializedComponent,
} from '../../../access';
import {
  fieldTypeOf,
  isComponentField,
  type ComponentFieldDefinition,
  type FieldDefinition,
  type GraphqlOutputName,
  type ScalarFieldType,
} from '../../../content-engine';
import {
  COMPONENT_UID_FIELD,
  GRAPHQL_SCHEMA_ERROR_MESSAGES,
} from '../../application/Graphql.constants';
import {
  BigIntScalar,
  DateScalar,
  DateTimeScalar,
  DecimalScalar,
  JsonScalar,
  TimeScalar,
} from './Scalars.rules';
import { MediaType, PageMetadataType } from './SharedTypes.entity';
import { componentTypeName, NameClaims } from './TypeNames.rules';

/** The definitions cannot make a valid schema (other than by a name clash). */
export class GraphqlSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GraphqlSchemaError';
  }
}

/** What a content or component field resolver reads: the serializer's output. */
type ValuesHolder = Pick<SerializedComponent, 'values' | 'components'>;

export const nonNull = <T extends GraphQLNullableOutputType>(type: T) => new GraphQLNonNull(type);
/** `[T!]`: items are never null, the list itself may be (a masked component). */
export const listOf = <T extends GraphQLNullableOutputType>(type: T) =>
  new GraphQLList(new GraphQLNonNull(type));

/** The graphql type object behind each name a field-type spec declares. */
const GRAPHQL_OUTPUT_TYPES: Readonly<Record<GraphqlOutputName, GraphQLOutputType>> = {
  String: GraphQLString,
  Int: GraphQLInt,
  Float: GraphQLFloat,
  BigInt: BigIntScalar,
  Decimal: DecimalScalar,
  Boolean: GraphQLBoolean,
  Date: DateScalar,
  DateTime: DateTimeScalar,
  Time: TimeScalar,
  Json: JsonScalar,
  Media: MediaType,
  PageMetadata: PageMetadataType,
};

function outputTypeOfScalar(fieldType: ScalarFieldType): GraphQLOutputType {
  const spec = fieldTypeOf(fieldType);
  if (spec === undefined) {
    throw new GraphqlSchemaError(GRAPHQL_SCHEMA_ERROR_MESSAGES.UNKNOWN_FIELD_TYPE(fieldType));
  }
  return GRAPHQL_OUTPUT_TYPES[spec.graphqlOutput];
}

/** System fields of a record; `createdBy` / `updatedBy` are absent for some actors. */
const SYSTEM_OUTPUT_TYPES: Readonly<Record<RecordSystemField, GraphQLOutputType>> = {
  documentId: nonNull(GraphQLID),
  version: nonNull(GraphQLInt),
  publishedAt: DateTimeScalar,
  locale: GraphQLString,
  createdAt: nonNull(DateTimeScalar),
  updatedAt: nonNull(DateTimeScalar),
  createdBy: GraphQLInt,
  updatedBy: GraphQLInt,
};

export function systemFieldConfigs(): GraphQLFieldConfigMap<unknown, unknown> {
  return Object.fromEntries(
    RECORD_SYSTEM_FIELDS.map((name) => [name, { type: SYSTEM_OUTPUT_TYPES[name] }]),
  );
}

/**
 * The content fields of one object type. Each reads the serializer's output
 * (`values` or `components`), so masking is decided there and only there:
 * nothing is recomputed. Every content field is nullable: masked = `"***"`
 * or `null`, a masked component = `null` (never `[]`); a non-repeatable
 * component is its one item or `null`.
 */
export function contentFieldConfigs(
  fields: readonly FieldDefinition[],
  typeFor: (field: ComponentFieldDefinition) => GraphQLObjectType,
): GraphQLFieldConfigMap<ValuesHolder, unknown> {
  const configs: GraphQLFieldConfigMap<ValuesHolder, unknown> = {};
  for (const field of fields) {
    const { name } = field;
    if (isComponentField(field)) {
      const type = typeFor(field);
      const repeatable = field.repeatable === true;
      // The serializer always yields a list (at most one item when not
      // repeatable) or null for a masked component.
      configs[name] = {
        type: repeatable ? listOf(type) : type,
        resolve: (source) => {
          const items = source.components[name] ?? null;
          return repeatable ? items : (items?.[0] ?? null);
        },
      };
    } else {
      configs[name] = {
        type: outputTypeOfScalar(field.type),
        resolve: (source) => source.values[name] ?? null,
      };
    }
  }
  return configs;
}

export function componentTypeOf(
  parentName: string,
  field: ComponentFieldDefinition,
  describe: string,
  claims: NameClaims,
): GraphQLObjectType {
  const name = componentTypeName(parentName, field.component);
  const source = `${describe} component "${field.name}"`;
  claims.claim(name, source);
  return new GraphQLObjectType({
    name,
    fields: {
      [COMPONENT_UID_FIELD]: { type: nonNull(GraphQLID) },
      ...contentFieldConfigs(field.fields, (child) => componentTypeOf(name, child, source, claims)),
    },
  });
}
