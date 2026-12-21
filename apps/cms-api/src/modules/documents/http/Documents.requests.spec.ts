import { describeError } from '../../../common/http/DescribeHttpException.rules';
import { parseListQuery } from './Documents.requests';

function refusalOf(query: unknown) {
  try {
    parseListQuery(query);
  } catch (error) {
    return describeError(error);
  }
  return undefined;
}

describe('parseListQuery', () => {
  it('defaults to published, page 1, 20 per page, newest update first', () => {
    expect(parseListQuery({})).toEqual({
      status: 'published',
      page: 1,
      pageSize: 20,
      sort: [{ path: 'updatedAt', direction: 'desc' }],
      filters: [],
    });
  });

  it('reads flat filter keys with and without an operator', () => {
    const query = parseListQuery({
      'filter[title]': 'a',
      'filter[priority][gte]': '3',
      'filter[priority][in]': ['1', '2'],
      'filter[reference.name]': 'Ann',
    });
    expect(query.filters).toEqual([
      { path: 'title', op: 'eq', values: ['a'], join: 'and' },
      { path: 'priority', op: 'gte', values: ['3'], join: 'and' },
      { path: 'priority', op: 'in', values: ['1', '2'], join: 'and' },
      { path: 'reference.name', op: 'eq', values: ['Ann'], join: 'and' },
    ]);
  });

  it('reads ordered where conditions with their joins', () => {
    const query = parseListQuery({
      'where[2][priority][gte]': '3',
      'where[0][title][ncontains]': 'a',
      'where[1][updatedAt][between]': ['2026-01-01', '2026-02-01'],
      'join[1]': 'and',
      'join[2]': 'or',
    });
    expect(query.filters).toEqual([
      { path: 'title', op: 'ncontains', values: ['a'], join: 'and' },
      { path: 'updatedAt', op: 'between', values: ['2026-01-01', '2026-02-01'], join: 'and' },
      { path: 'priority', op: 'gte', values: ['3'], join: 'or' },
    ]);
  });

  it('takes a missing join as and and a missing operator as eq', () => {
    expect(
      parseListQuery({ 'where[0][title]': 'a', 'where[1][title]': 'b' }).filters.map(
        ({ op, join }) => [op, join],
      ),
    ).toEqual([
      ['eq', 'and'],
      ['eq', 'and'],
    ]);
  });

  it.each([
    [{ 'where[1][title]': 'a' }],
    [{ 'where[0][title]': 'a', 'where[2][title]': 'b' }],
    [{ 'where[0][title]': 'a', 'join[0]': 'or' }],
    [{ 'where[0][title]': 'a', 'where[1][title]': 'b', 'join[1]': 'xor' }],
    [{ 'where[0][title]': 'a', 'join[1]': 'or' }],
    [{ 'where[0][title]': 'a', 'filter[title]': 'b' }],
    [{ 'where[0][title': 'a' }],
    [{ 'where[0][title][between]': 'a' }],
    [{ 'where[0][title][like]': 'a' }],
    [{ 'join[1]': 'and' }],
  ])('refuses the where query %j', (query) => {
    expect(() => parseListQuery(query)).toThrow(Error);
  });

  it('reads sort keys, "-" meaning descending', () => {
    expect(parseListQuery({ sort: 'title,-priority' }).sort).toEqual([
      { path: 'title', direction: 'asc' },
      { path: 'priority', direction: 'desc' },
    ]);
  });

  it.each([
    [{ 'filter[title': 'a' }],
    [{ 'filter[]': 'a' }],
    [{ 'filter[a][b][c]': 'a' }],
    [{ 'filter[title][like]': 'a' }],
    [{ 'filter[title]': ['a', 'b'] }],
    [{ 'filter[title][in]': [] }],
    [{ 'filter[title]': 'x'.repeat(256) }],
    [{ 'filter[1bad]': 'a' }],
    [{ 'filter[title]': { nested: 'a' } }],
    [{ sort: 'title;drop' }],
    [{ sort: '--title' }],
    [{ sort: 'a,b,c,d' }],
    [{ sort: ['a', 'b'] }],
    [{ status: 'DRAFT' }],
    [{ page: '0' }],
    [{ page: '10001' }],
    [{ pageSize: '0' }],
    [{ other: 'x' }],
  ])('rejects %j', (query) => {
    expect(refusalOf(query)).toMatchObject({
      statusCode: 400,
      errorCode: 'ACCESS_INVALID_REQUEST',
    });
  });

  it('rejects more filters than the limit', () => {
    const query = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`filter[f${i}]`, 'x']));
    expect(refusalOf(query)).toMatchObject({
      statusCode: 400,
      errorCode: 'ACCESS_INVALID_REQUEST',
    });
  });

  it('never echoes a submitted value in the error', () => {
    const response = JSON.stringify(
      refusalOf({ 'filter[title]': 'x'.repeat(300), sort: 'SECRET;' }),
    );
    expect(response).toContain('ACCESS_INVALID_REQUEST');
    expect(response).not.toMatch(/SECRET|xxxx/);
  });
});
