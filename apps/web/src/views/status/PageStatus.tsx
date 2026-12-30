import type { Metadata } from 'next';

import { isListedInSitemap } from '@/features/page-metadata/PageMetadata.graphql';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { ModuleStatus } from '@/features/status/ModuleStatus';
import {
  loadModuleStatusMetadata,
  loadModuleStatusText,
} from '@/features/status/ModuleStatus.server';

const STATUS_PATH = '/status';

/** `/status` takes its values from `page-status.metadata` over the PS-20 defaults: the root title, the canonical `/status`, no share picture. */
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadataOf({
    path: STATUS_PATH,
    title: null,
    description: null,
    stored: await loadModuleStatusMetadata(),
    hasOwnShareImage: false,
  });
}

/** `/status` while `page-status.metadata` does not mark it noindex (PS-4, PS-20); a failed read leaves it listed. */
export async function livePathsOfStatus(): Promise<string[]> {
  return isListedInSitemap(await loadModuleStatusMetadata()) ? [STATUS_PATH] : [];
}

export default async function PageStatus() {
  return <ModuleStatus text={await loadModuleStatusText()} />;
}
