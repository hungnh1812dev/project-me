import { API_ENDPOINTS } from '@configs/Api.endpoints';
import type { AxiosInstance } from 'axios';

const { BACKUPS } = API_ENDPOINTS;

/** One row of `GET /backups`. Times are UTC ISO strings parsed from the file name. */
export interface BackupFile {
  /** The object key; the only value sent back to ask for a link. */
  key: string;
  kind: 'daily' | 'monthly';
  fileName: string;
  createdAt: string;
  sizeBytes: number;
}

/** One row of `GET /backups` for a non-owner reader such as a reviewer (RV-11): no key or file name. */
export type ReviewerBackup = Pick<BackupFile, 'kind' | 'createdAt' | 'sizeBytes'>;

/** A non-owner reader gets only the count: no totals, latest time or stale flag. */
export interface ReviewerBackupsList {
  data: ReviewerBackup[];
  meta: { count: number };
}

export function isOwnerBackupsList(list: BackupsList | ReviewerBackupsList): list is BackupsList {
  return 'totalBytes' in list.meta;
}

export interface BackupsList {
  data: BackupFile[];
  meta: {
    count: number;
    totalBytes: number;
    latestAt: string | null;
    /** No daily backup newer than 26 hours. */
    isStale: boolean;
  };
}

export interface DownloadLinkInput {
  key: string;
  password: string;
  code: string;
}

/** A bearer URL that works for about a minute: use it once, never store it. */
export interface DownloadLink {
  url: string;
  fileName: string;
  expiresAt: string;
}

export function createBackupsApi(client: AxiosInstance) {
  return {
    list: async (): Promise<BackupsList | ReviewerBackupsList> => {
      const { data } = await client.get<BackupsList | ReviewerBackupsList>(BACKUPS.LIST);
      return data;
    },

    createDownloadLink: async (input: DownloadLinkInput): Promise<DownloadLink> => {
      const { data } = await client.post<DownloadLink>(BACKUPS.DOWNLOAD_LINKS, input);
      return data;
    },
  };
}

export type BackupsApi = ReturnType<typeof createBackupsApi>;
