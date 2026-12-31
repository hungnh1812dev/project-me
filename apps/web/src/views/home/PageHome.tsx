import type { Metadata } from 'next';

import { isHiddenFromSearch } from '@/features/page-metadata/PageMetadata.graphql';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { ModuleStatus } from '@/features/status/ModuleStatus';
import { loadModuleStatusText } from '@/features/status/ModuleStatus.server';

const HOME_PATH = '/';

/** `/` takes its values from `header.metadata` over the PS-20 defaults: the app name as title, the canonical `/`, no share picture. */
export async function generateMetadata(): Promise<Metadata> {
  const siteHeader = await loadSiteHeader();
  return pageMetadataOf({
    path: HOME_PATH,
    title: null,
    description: null,
    stored: siteHeader?.header.metadata,
    hideSearchEngine: siteHeader?.header.hideSearchEngine,
    hasOwnShareImage: false,
  });
}

/** `/` while `header.hideSearchEngine` is not on (PS-4, PS-20); a failed header read leaves it listed. */
export async function livePathsOfHome(): Promise<string[]> {
  const siteHeader = await loadSiteHeader();
  return isHiddenFromSearch(siteHeader?.header.hideSearchEngine) ? [] : [HOME_PATH];
}

export default async function PageHome() {
  return <ModuleStatus text={await loadModuleStatusText()} />;
}
