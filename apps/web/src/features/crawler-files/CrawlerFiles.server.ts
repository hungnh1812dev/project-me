import 'server-only';

import type { MetadataRoute } from 'next';
import { connection } from 'next/server';

import type { AppEnv } from '@/config/env/AppEnv.rules';
import { getServerEnv } from '@/config/env/Server.env';
import {
  CRAWLER_FILE_PATHS,
  CV_PAGE_PATH,
  isCvPagePath,
  SITEMAP_PAGE_PATHS,
} from '@/config/http/Api.endpoints';

const ROBOTS_USER_AGENT_ALL = '*';
const ALLOW_ALL_PATH = '/';
/** Keeps crawlers off the BFF; covers `BFF_BASE_PATH` (`/api/v1`). */
const BFF_DISALLOWED_PREFIX = '/api/';
const DISALLOW_ALL_PATH = '/';

/** One view's addresses that answer 200 now (AM-11): its path when published, `[]` when not; a failed read rejects. */
export type LivePathsSource = () => Promise<readonly string[]>;

interface CrawlerOrigin {
  webOrigin: string;
}

/** Only the production stack is indexable (PS-4); every other `APP_ENV` disallows the whole site. */
export function buildRobots({
  appEnv,
  webOrigin,
}: CrawlerOrigin & { appEnv: AppEnv }): MetadataRoute.Robots {
  const rules: MetadataRoute.Robots['rules'] =
    appEnv === 'production'
      ? {
          userAgent: ROBOTS_USER_AGENT_ALL,
          allow: ALLOW_ALL_PATH,
          disallow: [BFF_DISALLOWED_PREFIX, CV_PAGE_PATH],
        }
      : { userAgent: ROBOTS_USER_AGENT_ALL, disallow: DISALLOW_ALL_PATH };
  return { rules, sitemap: `${webOrigin}${CRAWLER_FILE_PATHS.SITEMAP}` };
}

export function buildSitemap({
  webOrigin,
  pagePaths,
}: CrawlerOrigin & { pagePaths: readonly string[] }): MetadataRoute.Sitemap {
  return pagePaths
    .filter((pagePath) => !isCvPagePath(pagePath))
    .map((pagePath) => ({ url: `${webOrigin}${pagePath}` }));
}

/** Per request: the origin and stack come from the runtime env, never from the build. */
export async function readRobots(): Promise<MetadataRoute.Robots> {
  await connection();
  const { appEnv, webOrigin } = getServerEnv();
  return buildRobots({ appEnv, webOrigin });
}

/** A source that fails leaves only its own paths out; the sitemap still answers (AM-11). */
async function livePathsOf(source: LivePathsSource): Promise<readonly string[]> {
  try {
    return await source();
  } catch {
    return [];
  }
}

/** `SITEMAP_PAGE_PATHS`, then each source's paths in the order given. */
export async function readSitemap(
  livePageSources: readonly LivePathsSource[] = [],
): Promise<MetadataRoute.Sitemap> {
  await connection();
  const { webOrigin } = getServerEnv();
  const livePaths = await Promise.all(livePageSources.map(livePathsOf));
  return buildSitemap({ webOrigin, pagePaths: [...SITEMAP_PAGE_PATHS, ...livePaths.flat()] });
}
