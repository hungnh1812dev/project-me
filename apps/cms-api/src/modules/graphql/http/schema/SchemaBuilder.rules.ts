import { GraphQLObjectType, GraphQLSchema, printSchema, type GraphQLFieldConfigMap } from 'graphql';

import type { ContentTypeDefinition, DerivedContentFile } from '../../../content-engine';
import {
  GRAPHQL_SCHEMA_ERROR_MESSAGES,
  GRAPHQL_SDL_FILE_NAME,
  QUERY_TYPE_NAME,
} from '../../application/Graphql.constants';
import { GraphqlSchemaError } from './ContentFields.rules';
import { buildContentType, type RootClaims } from './ContentRoots.rules';
import { FILTER_INPUTS } from './FilterInputs.rules';
import {
  BigIntScalar,
  DateScalar,
  DateTimeScalar,
  DecimalScalar,
  JsonScalar,
  TimeScalar,
} from './Scalars.rules';
import {
  DocumentStatusEnum,
  MediaType,
  PageMetaType,
  SortDirectionEnum,
} from './SharedTypes.entity';
import { GraphqlNameClashError, NameClaims, newTypeNameClaims } from './TypeNames.rules';

export { GraphqlNameClashError };

const SHARED_TYPES = [
  DateScalar,
  DateTimeScalar,
  TimeScalar,
  BigIntScalar,
  DecimalScalar,
  JsonScalar,
  DocumentStatusEnum,
  SortDirectionEnum,
  PageMetaType,
  MediaType,
  ...Object.values(FILTER_INPUTS),
];

/**
 * The GraphQL schema of the content definitions (SPEC D18, docs/modules/
 * graphql.md "Schema"). Pure: no Nest, no database. Every caller gets the
 * same schema unless `canList` leaves a list field out; who may see what is decided by the validation rule and by the
 * serializer. Resolvers of the root fields are attached by the endpoint
 * (GQ2), which finds them through `extensions.abyss`.
 * @throws GraphqlNameClashError when two sources generate the same name.
 * @throws GraphqlSchemaError when there is no content type.
 */
export function buildGraphqlSchema(
  definitions: readonly ContentTypeDefinition[],
  canList: (slug: string) => boolean = () => true,
): GraphQLSchema {
  if (definitions.length === 0) {
    throw new GraphqlSchemaError(GRAPHQL_SCHEMA_ERROR_MESSAGES.NO_CONTENT_TYPES);
  }
  const claims: RootClaims = {
    types: newTypeNameClaims(),
    queryFields: new NameClaims(),
  };
  const sorted = [...definitions].sort((a, b) => a.slug.localeCompare(b.slug));
  const queryFields = sorted.reduce<GraphQLFieldConfigMap<unknown, unknown>>(
    (fields, definition) => ({
      ...fields,
      ...buildContentType(definition, claims, canList),
    }),
    {},
  );
  return new GraphQLSchema({
    query: new GraphQLObjectType({
      name: QUERY_TYPE_NAME,
      fields: queryFields,
    }),
    types: SHARED_TYPES,
  });
}

/** The committed SDL text (SPEC D18): the one place that prints it, for the CLI and the schema save. */
export function renderContentSdl(definitions: readonly ContentTypeDefinition[]): string {
  return `${printSchema(buildGraphqlSchema(definitions))}\n`;
}

/** The SDL as a file the content engine regenerates with every definition change. */
export const CONTENT_SDL_FILE: DerivedContentFile = {
  fileName: GRAPHQL_SDL_FILE_NAME,
  render: renderContentSdl,
};
