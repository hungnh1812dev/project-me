import type { Metadata } from 'next';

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

export default async function PageStatus() {
  return <ModuleStatus text={await loadModuleStatusText()} />;
}
