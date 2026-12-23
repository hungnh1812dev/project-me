import {
  GraphQLEnumType,
  GraphQLID,
  GraphQLInputObjectType,
  GraphQLInt,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLString,
  type GraphQLFieldConfigMap,
} from 'graphql';

import { PAGINATION } from '../../../../common/validation/SharedSchemas.rules';
import { MASKED_FIELDS_KEY, RECORD_SYSTEM_FIELDS, type ConditionValueKind } from '../../../access';
import type { ContentTypeDefinition } from '../../../content-engine';
import { DEFAULT_DOCUMENT_STATUS, queryKindOfField, SYSTEM_FIELD_KINDS } from '../../../documents';
import {
  ROOT_FIELD_EXTENSION_KEY,
  ROOT_OPERATIONS,
  type RootFieldExtension,
} from '../../application/Graphql.constants';
import {
  componentTypeOf,
  contentFieldConfigs,
  listOf,
  nonNull,
  systemFieldConfigs,
} from './ContentFields.rules';
import { FILTER_INPUTS } from './FilterInputs.rules';
import { DocumentStatusEnum, PageMetaType, SortDirectionEnum } from './SharedTypes.entity';
import { rootNamesOf, type NameClaims } from './TypeNames.rules';

/** What a list query may filter and sort on, name -> kind (the REST rule). */
function queryableFields(definition: ContentTypeDefinition): Map<string, ConditionValueKind> {
  const queryable = new Map<string, ConditionValueKind>(
    RECORD_SYSTEM_FIELDS.map((name) => [name, SYSTEM_FIELD_KINDS[name]]),
  );
  for (const field of definition.fields) {
    const kind = queryKindOfField(field);
    if (kind !== undefined) queryable.set(field.name, kind);
  }
  return queryable;
}

export interface RootClaims {
  types: NameClaims;
  queryFields: NameClaims;
}

function rootExtensions(slug: string, operation: RootFieldExtension['operation']) {
  const extension: RootFieldExtension = { slug, operation };
  return { [ROOT_FIELD_EXTENSION_KEY]: extension };
}

const statusArg = {
  type: DocumentStatusEnum,
  defaultValue: DEFAULT_DOCUMENT_STATUS,
};

export function buildContentType(
  definition: ContentTypeDefinition,
  claims: RootClaims,
  canList: (slug: string) => boolean,
): GraphQLFieldConfigMap<unknown, unknown> {
  const { slug } = definition;
  const describe = `content type "${slug}"`;
  const names = rootNamesOf(slug);

  claims.types.claim(names.type, describe);
  const documentType = new GraphQLObjectType({
    name: names.type,
    fields: {
      ...systemFieldConfigs(),
      ...contentFieldConfigs(definition.fields, (field) =>
        componentTypeOf(names.type, field, describe, claims.types),
      ),
      [MASKED_FIELDS_KEY]: {
        type: nonNull(listOf(GraphQLString)),
        description:
          'Paths of the fields the caller may not read; their values are masked or null.',
      },
    },
  });

  claims.queryFields.claim(names.itemField, describe);
  if (definition.kind === 'single') {
    return {
      [names.itemField]: {
        type: documentType,
        args: { status: statusArg },
        extensions: rootExtensions(slug, ROOT_OPERATIONS.SINGLE),
      },
    };
  }

  for (const name of [names.page, names.filter, names.sort, names.sortField]) {
    claims.types.claim(name, describe);
  }
  claims.queryFields.claim(names.listField, describe);

  const queryable = queryableFields(definition);
  const sortField = new GraphQLEnumType({
    name: names.sortField,
    values: Object.fromEntries([...queryable.keys()].map((name) => [name, { value: name }])),
  });
  const sort = new GraphQLInputObjectType({
    name: names.sort,
    fields: {
      field: { type: new GraphQLNonNull(sortField) },
      direction: { type: SortDirectionEnum, defaultValue: 'asc' },
    },
  });
  const filter = new GraphQLInputObjectType({
    name: names.filter,
    description: 'One optional entry per filterable field; entries are AND-ed.',
    fields: Object.fromEntries(
      [...queryable].map(([name, kind]) => [name, { type: FILTER_INPUTS[kind] }]),
    ),
  });
  const page = new GraphQLObjectType({
    name: names.page,
    fields: {
      data: { type: nonNull(listOf(documentType)) },
      meta: { type: nonNull(PageMetaType) },
    },
  });

  const itemField: GraphQLFieldConfigMap<unknown, unknown> = {
    [names.itemField]: {
      type: documentType,
      args: {
        documentId: { type: new GraphQLNonNull(GraphQLID) },
        status: statusArg,
      },
      extensions: rootExtensions(slug, ROOT_OPERATIONS.ITEM),
    },
  };
  // CM-13: an actor who may not list the type has no list field at all, so
  // graphql-js answers "unknown field" (and the page, filter and sort types,
  // reachable only through it, are absent too).
  if (!canList(slug)) return itemField;
  return {
    ...itemField,
    [names.listField]: {
      type: page,
      args: {
        status: statusArg,
        page: { type: GraphQLInt, defaultValue: PAGINATION.FIRST_PAGE },
        pageSize: {
          type: GraphQLInt,
          defaultValue: PAGINATION.DEFAULT_PAGE_SIZE,
        },
        sort: { type: new GraphQLList(new GraphQLNonNull(sort)) },
        filter: { type: filter },
      },
      extensions: rootExtensions(slug, ROOT_OPERATIONS.LIST),
    },
  };
}
