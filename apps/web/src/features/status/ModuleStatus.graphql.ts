import {
  PAGE_METADATA_FIELDS,
  type PageMetadataRead,
} from '@/features/page-metadata/PageMetadata.graphql';

/** Text of the module status and its card; each state has its own key. */
export interface ModuleStatusText {
  title: string;
  description: string;
  cardTitle: string;
  cardDescription: string;
  endpointLabel: string;
  lastCheckedLabel: string;
  notCheckedYet: string;
  stateChecking: string;
  stateOk: string;
  stateError: string;
  errorHint: string;
  checkAgain: string;
  /** The status page's stored page metadata, read again by the metadata owner (WEB-16). */
  metadata?: PageMetadataRead | null;
}

export interface ModuleStatus {
  statusText: ModuleStatusText;
}

/** The module status text; `statusText` is a GraphQL alias of the cms-api root field `pageStatus`. */
export const MODULE_STATUS_QUERY = `query ModuleStatus {
statusText: pageStatus {
    title
    description
    cardTitle
    cardDescription
    endpointLabel
    lastCheckedLabel
    notCheckedYet
    stateChecking
    stateOk
    stateError
    errorHint
    checkAgain
    metadata {
      ${PAGE_METADATA_FIELDS}
    }
  }
}`;
