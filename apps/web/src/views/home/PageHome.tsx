import type { Metadata } from 'next';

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
    hasOwnShareImage: false,
  });
}

export default async function PageHome() {
  return <ModuleStatus text={await loadModuleStatusText()} />;
}
