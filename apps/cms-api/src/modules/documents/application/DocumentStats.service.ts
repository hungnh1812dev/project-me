import { Inject, Injectable } from '@nestjs/common';

import { SharedAnswerCache } from '../../../common/cache/SharedAnswer.cache';
import { MS_PER_MINUTE } from '../../../common/constants/Time.constants';
import { Clock } from '../../../common/time/Clock.service';
import { ContentRegistry, type RegisteredContentType } from '../../content-engine';
import type { PublishState } from '../domain/Documents.constants';

/** CE-25: the documents are counted at most once in this time. */
export const DOCUMENT_STATS_CACHE_TTL_MS = 30 * MS_PER_MINUTE;

const CACHE_KEY = 'all';

export type PublishStateCounts = Readonly<Record<PublishState, number>>;

/** Counts documents and can read none, unlike `DocumentRepository`. */
export interface PublishStateCounter {
  /** How many documents of the given types, which all have draft and publish, are in each state. */
  countByPublishState(types: readonly RegisteredContentType[]): Promise<PublishStateCounts>;
}

export const PUBLISH_STATE_COUNTER = Symbol('PUBLISH_STATE_COUNTER');

/** The whole answer of `GET /document-stats`: totals only, the same for every caller. */
export interface DocumentStats {
  readonly counts: PublishStateCounts;
  /** When the documents were counted. */
  readonly countedAt: string;
}

/** CE-25: how many documents of the draft-and-publish types are in each state. */
@Injectable()
export class DocumentStatsService {
  private readonly cache = new SharedAnswerCache<DocumentStats>(DOCUMENT_STATS_CACHE_TTL_MS);

  constructor(
    @Inject(PUBLISH_STATE_COUNTER) private readonly counter: PublishStateCounter,
    private readonly registry: ContentRegistry,
    private readonly clock: Clock,
  ) {}

  stats(): Promise<DocumentStats> {
    const now = this.clock.now();
    return this.cache.answerOf(CACHE_KEY, now, async () => {
      const registry = await this.registry.registry();
      const types = registry
        .slugs()
        .map((slug) => registry.resolve(slug))
        .filter(({ definition }) => definition.draftAndPublish);
      return {
        counts: await this.counter.countByPublishState(types),
        countedAt: new Date(now).toISOString(),
      };
    });
  }

  /** Test stacks only, after a database restore. */
  dropCached(): void {
    this.cache.clear();
  }
}
