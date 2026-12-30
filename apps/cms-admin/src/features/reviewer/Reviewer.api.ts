import { API_ENDPOINTS } from '@config/Api.endpoints';
import type { ReviewerVisitorRole } from '@config/Reviewer.constants';
import type { PageMeta } from '@lib/Api.client';
import type { AxiosInstance } from 'axios';

const { REVIEWER } = API_ENDPOINTS;

/**
 * One row of `GET /reviewer/sessions`. The visitor's IP is never returned.
 * A session from before the rich text note has an empty `note` and keeps
 * its plain `notes` and `purposeTags` instead.
 */
export interface ReviewerSession {
  /** The ephemeral reviewer account's document id. */
  id: string;
  /** Sanitised HTML typed by the visitor, null when they wrote none: show it only through `RichtextView`. */
  note: string | null;
  /** A `ReviewerVisitorRole`; an old session has free text from its visitor (render as text only) or null. */
  visitorRole: string | null;
  /** Legacy plain text from a visitor: render as text only. */
  purposeTags: string[];
  notes: string | null;
  userAgent: string | null;
  createdAt: string;
  /** When the pass stops working. */
  expiresAt: string;
  endedAt: string | null;
  /** Whether the session still counts against the seat limit. */
  holdsSeat: boolean;
}

/** `meta` of the session log: the seats in use out of the maximum. */
export interface ReviewerSessionsMeta extends PageMeta {
  seatsInUse: number;
  maxSeats: number;
}

export interface ReviewerSessionsPage {
  data: ReviewerSession[];
  meta: ReviewerSessionsMeta;
}

/** `GET /reviewer/status`: `isOpen` is true when an entry can succeed now. */
export interface ReviewerStatus {
  enabled: boolean;
  isOpen: boolean;
}

export interface ReviewerEntryInput {
  visitorRole: ReviewerVisitorRole;
  /** The visitor's note: HTML typed in the entry form, empty when they wrote none. */
  note: string;
  turnstileToken: string;
}

/** Body of an entry and of a pass renewal. The pass itself stays in an HttpOnly cookie. */
export interface ReviewerPassGrant {
  accessToken: string;
  expiresAt: string;
  /** Subjects the reviewer role may read: the console shows only those views. */
  readableSubjects: string[];
  /** Seconds without a cms-api request after which the session ends (RV-16). */
  idleTimeoutSeconds: number;
}

/**
 * Only the pass routes send the pass cookie. Entry, renewal and leave carry no
 * Bearer and are never refreshed and retried: their 401 is the answer.
 */
const PASS_ROUTE_CONFIG = { withCredentials: true, shouldSkipAuthRefresh: true } as const;

export function createReviewerApi(client: AxiosInstance) {
  const api = {
    getStatus: async (): Promise<ReviewerStatus> => {
      const { data } = await client.get<ReviewerStatus>(REVIEWER.STATUS);
      return { enabled: data.enabled === true, isOpen: data.isOpen === true };
    },

    isEnabled: async (): Promise<boolean> => (await api.getStatus()).enabled,

    enter: async (input: ReviewerEntryInput): Promise<ReviewerPassGrant> => {
      const { data } = await client.post<ReviewerPassGrant>(
        REVIEWER.SESSIONS,
        input,
        PASS_ROUTE_CONFIG,
      );
      return data;
    },

    renewPass: async (): Promise<ReviewerPassGrant> => {
      const { data } = await client.post<ReviewerPassGrant>(
        REVIEWER.PASS_TOKEN,
        undefined,
        PASS_ROUTE_CONFIG,
      );
      return data;
    },

    leave: async (): Promise<void> => {
      await client.delete(REVIEWER.PASS, PASS_ROUTE_CONFIG);
    },

    /** Switching off also ends every live reviewer session. */
    setEnabled: async (enabled: boolean): Promise<boolean> => {
      const { data } = await client.put<{ enabled: boolean }>(REVIEWER.SETTINGS, { enabled });
      return data.enabled === true;
    },

    listSessions: async (page: number, pageSize: number): Promise<ReviewerSessionsPage> => {
      const { data } = await client.get<ReviewerSessionsPage>(REVIEWER.SESSIONS, {
        params: { page, pageSize },
      });
      return data;
    },
  };
  return api;
}

export type ReviewerApi = ReturnType<typeof createReviewerApi>;
