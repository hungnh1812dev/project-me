import type { IAppConfig } from '../../../config/AppConfig.setup';
import { type AccessPolicyService, type ActorContext } from '../../access';
import { type ContentRegistry } from '../../content-engine';
import { type DocumentsQueryService } from '../../documents';
import { GraphqlExecutor, GraphqlSchemaProvider } from './Graphql.executor';
import { buildGraphqlSchema } from './schema/SchemaBuilder.rules';

const schema = buildGraphqlSchema([
  {
    slug: 'article',
    displayName: 'Article',
    kind: 'collection',
    draftAndPublish: true,
    fields: [{ name: 'title', type: 'string' }],
  },
]);
const actor = {} as ActorContext;

const documentsStub = {
  canList: () => Promise.resolve(true),
} as unknown as DocumentsQueryService;

function executor(isProduction: boolean, canRead = true) {
  return new GraphqlExecutor(
    {
      schemaFor: () => Promise.resolve(schema),
      slugs: () => Promise.resolve(['article']),
    } as unknown as GraphqlSchemaProvider,
    {
      policy: () =>
        Promise.resolve({
          evaluator: { rowFilter: () => ({ allowed: canRead }) },
        }),
    } as unknown as AccessPolicyService,
    documentsStub,
    { isProduction } as IAppConfig,
  );
}
const messages = async (e: GraphqlExecutor, query: string) =>
  (await e.run(actor, { query }, 'rid')).body.errors?.map((error) => error.message);

describe('GraphqlExecutor', () => {
  it('allows introspection outside production, refuses it in production', async () => {
    const query = '{ __schema { queryType { name } } }';
    const dev = await executor(false).run(actor, { query }, 'rid');
    expect(dev.status).toBe(200);
    const prod = await executor(true).run(actor, { query }, 'rid');
    expect(prod.status).toBe(400);
    expect(prod.body.data).toBeUndefined();
    expect(prod.body.errors?.[0]?.extensions.code).toBe('GRAPHQL_VALIDATION_FAILED');
  });

  it('strips suggestions in production only', async () => {
    const query = '{ articleList { data { titl } } }';
    expect((await messages(executor(false), query))?.[0]).toContain('Did you mean');
    expect((await messages(executor(true), query))?.[0]).toBe(
      'Cannot query field "titl" on type "Article".',
    );
  });

  it('a hidden type is the same error as an unknown one, with no hint', async () => {
    const hidden = await messages(executor(false, false), '{ articleLis { meta { total } } }');
    expect(hidden).toEqual(['Cannot query field "articleLis" on type "Query".']);
  });

  it('stops parsing a document over the token limit', async () => {
    const query = `{ ${'articleList '.repeat(2_100)} }`;
    const result = await executor(false).run(actor, { query }, 'rid');
    expect(result.status).toBe(400);
    expect(result.body.errors?.[0]?.extensions.code).toBe('GRAPHQL_LIMIT_EXCEEDED');
  });

  it('keeps a plain syntax error as GRAPHQL_PARSE_FAILED', async () => {
    const result = await executor(false).run(actor, { query: '{ ' }, 'rid');
    expect(result.status).toBe(400);
    expect(result.body.errors?.[0]?.extensions.code).toBe('GRAPHQL_PARSE_FAILED');
  });

  it('refuses an over-limit document before loading the policy or schema', async () => {
    const policy = jest.fn();
    const schemaFor = jest.fn();
    const guarded = new GraphqlExecutor(
      { schemaFor } as unknown as GraphqlSchemaProvider,
      { policy } as unknown as AccessPolicyService,
      documentsStub,
      { isProduction: false } as IAppConfig,
    );
    const query = `{ ${'a { '.repeat(9)}x${' }'.repeat(9)} }`;
    const result = await guarded.run(actor, { query }, 'rid');
    expect(result.status).toBe(400);
    expect(result.body.data).toBeUndefined();
    expect(result.body.errors?.[0]?.extensions.code).toBe('GRAPHQL_LIMIT_EXCEEDED');
    expect(policy).not.toHaveBeenCalled();
    expect(schemaFor).not.toHaveBeenCalled();
  });
});

describe('GraphqlSchemaProvider cache key', () => {
  const definition = (slug: string) => ({
    slug,
    displayName: slug,
    kind: 'collection' as const,
    draftAndPublish: false,
    fields: [{ name: 'title', type: 'string' }],
  });
  const registry = {
    registry: () =>
      Promise.resolve({
        slugs: () => ['cv', 'post'],
        resolve: (slug: string) => ({ definition: definition(slug) }),
      }),
  } as unknown as ContentRegistry;
  const provider = () =>
    new GraphqlSchemaProvider(registry, { list: jest.fn() } as unknown as DocumentsQueryService);
  const all = () => true;
  const queryFields = (built: Awaited<ReturnType<GraphqlSchemaProvider['schemaFor']>>) =>
    Object.keys(built.getQueryType()?.getFields() ?? {}).sort();

  it('leaves the list field of a type the actor may not list out of its schema', async () => {
    const fields = queryFields(await provider().schemaFor(all, (slug) => slug === 'post'));
    expect(fields).toEqual(['cv', 'post', 'postList']);
  });

  it('never serves a schema to an actor with a different listable set', async () => {
    const schemas = provider();
    const writer = await schemas.schemaFor(all, all);
    const reader = await schemas.schemaFor(all, (slug) => slug === 'post');
    expect(reader).not.toBe(writer);
    expect(await schemas.schemaFor(all, all)).toBe(writer);
    expect(queryFields(writer)).toContain('cvList');
    expect(queryFields(reader)).not.toContain('cvList');
  });
});
