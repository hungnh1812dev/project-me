/**
 * The single map of cms-api paths (SPEC §5, §9), relative to
 * `appEnv.apiBaseUrl`. No trailing slashes; the API client strips them anyway.
 */
export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    REFRESH: '/auth/refresh',
    LOGOUT: '/auth/logout',
    ME: '/auth/me',
  },
  /** One-time owner setup; public, no token needed for the status. */
  SETUP: {
    STATUS: '/setup/status',
    OWNER: '/setup/owner',
  },
  PASSWORD: {
    REQUEST_OTP: '/auth/password/request-otp',
    RESET: '/auth/password/reset',
    SET: '/auth/password/set',
    CHANGE: '/auth/password/change',
  },
  /** Two-factor endpoints. */
  TWO_FACTOR: {
    TOTP_SETUP: '/auth/2fa/totp/setup',
    ENABLE: '/auth/2fa/enable',
    DISABLE: '/auth/2fa/disable',
    VERIFY: '/auth/2fa/verify',
    EMAIL_CHALLENGE: '/auth/2fa/email-challenge',
    EMAIL_SEND_CODE: '/auth/2fa/email/send-code',
  },
  /** Accounts API. `id` is the account's document id. */
  ACCOUNTS: {
    LIST: '/accounts',
    DISABLE: (id: string) => `/accounts/${encodeURIComponent(id)}/disable`,
    ENABLE: (id: string) => `/accounts/${encodeURIComponent(id)}/enable`,
    RESEND_INVITE: (id: string) => `/accounts/${encodeURIComponent(id)}/invite/resend`,
  },
  /** Roles API. `id` is the role's document id. */
  ROLES: {
    LIST: '/roles',
    PERMISSIONS: (id: string) => `/roles/${encodeURIComponent(id)}/permissions`,
  },
  /** API tokens. `id` is the token's document id. */
  API_TOKENS: {
    LIST: '/api-tokens',
    ONE: (id: string) => `/api-tokens/${encodeURIComponent(id)}`,
    REVOKE: (id: string) => `/api-tokens/${encodeURIComponent(id)}/revoke`,
  },
  /** Read-only content types (field paths for the permission matrix). */
  CONTENT_TYPES: {
    LIST: '/content-types',
    VALIDATE: '/content-types/validate',
    SCHEMA_SAVE: '/content-types/schema-save',
    SCHEMA_DELETE: '/content-types/schema-save/delete',
    SCHEMA_FILES: '/content-types/schema-save/files',
    SCHEMA_FILE: (slug: string) => `/content-types/schema-save/files/${encodeURIComponent(slug)}`,
    ONE: (slug: string) => `/content-types/${encodeURIComponent(slug)}`,
  },
  /** Reviewer entry, pass (visitor) and sessions and the on/off switch (owner). */
  REVIEWER: {
    STATUS: '/reviewer/status',
    SESSIONS: '/reviewer/sessions',
    SETTINGS: '/reviewer/settings',
    /** The visitor's pass cookie: renew the access token, or leave. */
    PASS_TOKEN: '/reviewer/pass/token',
    PASS: '/reviewer/pass',
  },
  /** Owner-only list of backups and one-minute download links. */
  BACKUPS: {
    LIST: '/backups',
    DOWNLOAD_LINKS: '/backups/download-links',
  },
  /** Owner-only read of the security audit log. */
  AUDIT_LOGS: {
    LIST: '/audit-logs',
    SIGN_INS: '/audit-logs/sign-ins',
    SIGN_IN_STATS: '/audit-logs/sign-in-stats',
    PURGE: '/audit-logs/purge',
  },
  /** Shared counts made from the audit log (SA-18). */
  ACTIVITY_STATS: '/activity-stats',
  /** Shared totals of documents by state (CE-25). */
  DOCUMENT_STATS: '/document-stats',
  /** Media library. `id` = the file's uuid. */
  MEDIA: {
    LIST: '/media',
    ONE: (id: string) => `/media/${encodeURIComponent(id)}`,
    FILE: (id: string) => `/media/${encodeURIComponent(id)}/file`,
    /** What a reviewer gets for every image URL. */
    PLACEHOLDER_IMAGE: '/media-placeholders/image.svg',
  },
  /**
   * Documents by type kind (CE-10..CE-12, CE-15, CE-16). `slug` = content type,
   * `id` = document id; a single type has no document id.
   */
  DOCUMENTS: {
    SINGLE: {
      BY_SLUG: (slug: string) => `/documents/single/${encodeURIComponent(slug)}`,
      PUBLISH: (slug: string) => `/documents/single/${encodeURIComponent(slug)}/publish`,
      UNPUBLISH: (slug: string) => `/documents/single/${encodeURIComponent(slug)}/unpublish`,
      DISCARD: (slug: string) => `/documents/single/${encodeURIComponent(slug)}/discard`,
      PRESENCE: (slug: string) => `/documents/single/${encodeURIComponent(slug)}/presence`,
    },
    COLLECTION: {
      BY_SLUG: (slug: string) => `/documents/collection/${encodeURIComponent(slug)}`,
      BY_ID: (slug: string, id: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
      /** Bulk: `action` is create | publish | unpublish | delete. */
      BULK: (slug: string, action: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/bulk/${encodeURIComponent(action)}`,
      PUBLISH: (slug: string, id: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/publish`,
      UNPUBLISH: (slug: string, id: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/unpublish`,
      DISCARD: (slug: string, id: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/discard`,
      PRESENCE: (slug: string, id: string) =>
        `/documents/collection/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/presence`,
    },
  },
} as const;

/**
 * cms-api paths at the server root, outside `/api/v1` (API-3), relative to
 * `appEnv.apiOrigin`. `HEALTH` is cms-api's public health path; `/health/live`
 * and `/health/ready` are reached in the cluster only.
 */
export const API_ROOT_ENDPOINTS = {
  HEALTH: '/health',
} as const;
