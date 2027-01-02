import { Injectable } from '@nestjs/common';
import { sql, type SqlBool } from 'kysely';

import { CONTENT_DB_SCHEMA, type RegisteredContentType } from '../../content-engine';
import { ContentDbProvider } from '../../content-engine/adapters/ContentDatabase.adapter';
import type { PublishStateCounter, PublishStateCounts } from '../application/DocumentStats.service';
import { PUBLISH_STATES, type PublishState } from '../domain/Documents.constants';
import { publishStateSql } from './DocumentFilterSql.adapter';

/** Table names come only from the registry plans; no content column is selected. */
@Injectable()
export class KyselyPublishStateCounter implements PublishStateCounter {
  constructor(private readonly content: ContentDbProvider) {}

  async countByPublishState(types: readonly RegisteredContentType[]): Promise<PublishStateCounts> {
    const counts: Record<PublishState, number> = { draft: 0, modified: 0, published: 0 };
    const [first, ...others] = types.map((type) => this.statesOf(type.root.plan.name));
    if (first === undefined) return counts;
    const rows = await others.reduce((query, next) => query.unionAll(next), first).execute();
    for (const { state, total } of rows) {
      const name = PUBLISH_STATES[state];
      if (name !== undefined) counts[name] += Number(total);
    }
    return counts;
  }

  /** One row per state of a type; a document counts once, by its draft row. */
  private statesOf(table: string) {
    return this.content.db
      .withSchema(CONTENT_DB_SCHEMA)
      .selectFrom(table)
      .select([publishStateSql(table).as('state'), sql<string>`count(*)`.as('total')])
      .where(sql<SqlBool>`${sql.ref('published_at')} is null`)
      .groupBy(sql`1`);
  }
}
