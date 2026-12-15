/** Name of the refresh cookie set by cms-api (SPEC §6). */
export const REFRESH_COOKIE_NAME = '__Secure-abyss_rt';

/** Retries on CI only, where the stack may be slower to warm up. */
export const CI_RETRIES = 1;

/** Per-assertion timeout; the smoke stack runs production builds locally. */
export const EXPECT_TIMEOUT_MS = 10_000;

/** Mailpit REST API paths (https://mailpit.axllent.org/docs/api-v1/). */
export const MAILPIT_API = {
  SEARCH: '/api/v1/search',
  MESSAGE: '/api/v1/message',
} as const;

/** How long to wait for an OTP email to reach Mailpit, and how often to look. */
export const MAIL_WAIT_TIMEOUT_MS = 15_000;
export const MAIL_POLL_INTERVAL_MS = 500;

/** Digits of the emailed code; mirrors cms-api (checked by the constants contract spec). */
export const OTP_DIGITS = 6;

/** cms-api emails the code on a line of its own. */
export const OTP_IN_MAIL = new RegExp(`^(\\d{${OTP_DIGITS}})$`, 'm');

/** Reviewer notes limit; mirrors cms-api (checked by the constants contract spec). */
export const NOTES_MAX_LENGTH = 500;

/** Reviewer pass cookie: its name, its lifetime and the path it is sent on, below the API prefix (canonical "Reviewer session"). */
export const REVIEWER_PASS_COOKIE = {
  NAME: '__Secure-abyss_reviewer',
  MAX_AGE_SECONDS: 48 * 60 * 60,
  PATH_SEGMENT: '/reviewer',
} as const;

/** Reviewer error codes the specs assert on; mirror cms-api (checked by the constants contract spec). */
export const REVIEWER_ERROR_CODES = {
  PASS_INVALID: 'REVIEWER_PASS_INVALID',
  READ_ONLY: 'REVIEWER_READ_ONLY',
} as const;

/** Subjects the owner may grant the reviewer role `read` on, besides content types (RV-6); each is a published system subject. */
export const REVIEWER_READABLE_SYSTEM_SUBJECTS = ['media', 'roles', 'accounts', 'backups'] as const;

/** Host of the media storage provider; a reviewer session never loads from it (RV-10). */
export const MEDIA_STORAGE_HOST_PATTERN = /cloudinary\.com$/;

/** One worker at a time: for specs that change shared state, and the default when `E2E_WORKERS` is unset (ADR 0033). */
export const SERIAL_WORKERS = 1;

/** Playwright projects: `parallel` runs the untagged specs, `group-<name>` one shared-state group each, `serial` the `@serial` ones last (ADR 0033, ADR 0034). */
export const E2E_PROJECTS = { PARALLEL: 'parallel', SERIAL: 'serial' } as const;

/** Tag of a spec that changes state shared outside one group read; it runs alone in the `serial` project (ADR 0034 decision 1). */
export const SERIAL_TAG = '@serial';

/** A spec of a shared-state group carries `@group-<name>`; `<name>` is a `SPEC_GROUPS` key (ADR 0034 decision 2). */
export const GROUP_TAG_PREFIX = '@group-';

/** Playwright project of a group is `group-<name>`. */
export const GROUP_PROJECT_PREFIX = 'group-';

/**
 * Shared-state groups: specs that change the same state run one at a time inside their group, while groups and
 * untagged specs run side by side. Key: kebab-case name; add a group here and tag its specs, nothing else (ADR 0034).
 */
export const SPEC_GROUPS = {
  /** The reviewer role, its grants and its pass sessions (the single reviewer account and its activity rows). */
  'reviewer-role': { workers: 1 },
  /** The published CV documents, the public pages that render them, and the owner's avatar those pages and the menus show (the avatar specs read the same owner shells). */
  'published-cv': { workers: 1 },
  /** The published site header and not-found page (newest wins): the specs that publish them and the ones that read the header entries. */
  'site-header': { workers: 1 },
  /** The media library: its assets, folders and the files attached to documents. */
  'media-library': { workers: 1 },
} as const;

/** The slowest spec files listed at the end of a run, and the time above which a spec file is listed. */
export const SLOW_SPEC_COUNT = 15;
export const SLOW_SPEC_THRESHOLD_MS = 30_000;

/** TOTP time step of cms-api (D8): codes change every 30 s. */
export const TOTP_PERIOD_SECONDS = 30;
export const MS_PER_SECOND = 1_000;

/**
 * The 2FA spec waits up to two TOTP steps for fresh codes (cms-api rejects a
 * reused step) and reads two emails, so it needs more than the default 30 s.
 */
export const TWO_FACTOR_TEST_TIMEOUT_MS = 180_000;

/** Wait for a UI state that follows retried or slow API calls on a loaded host. */
export const SLOW_STATE_TIMEOUT_MS = 20_000;

/** Test timeout for a spec that waits on such states. */
export const SLOW_STATE_TEST_TIMEOUT_MS = 60_000;

/** HTTP statuses the specs assert on. */
export const HTTP = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  UNPROCESSABLE: 422,
  UNSUPPORTED_MEDIA_TYPE: 415,
  SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
} as const;

/** Distinguishes this run's data from earlier runs against the same stack. */
export const RUN_ID = Date.now().toString(36);

/** Collection of the smoke and dev stacks with lists, rich text and components; the admin specs use it. */
export const PAGE_CV_A_SLUG = 'page-cv-a';

/** Display name of page-cv-a; screens show it, never the slug. */
export const PAGE_CV_A_NAME = 'Page CV (Type A)';

/** Owner-only CV-B collection of the smoke and dev stacks. */
export const PAGE_CV_B_SLUG = 'page-cv-b';

/** Display name of page-cv-b; screens show it, never the slug. */
export const PAGE_CV_B_NAME = 'Page CV (Type B)';

/** Display names of the content types of the smoke and dev stacks (the repo schemas), by slug. */
export const CONTENT_TYPE_NAMES = {
  'common-text': 'Common Text',
  'cv-common-text': 'CV Common Text',
  header: 'Header',
  'module-auth': 'Module Auth',
  'module-consent': 'Consent Banner',
  footer: 'Footer',
  'page-not-found': 'Page Not Found',
  'page-status': 'Page Status',
  [PAGE_CV_A_SLUG]: PAGE_CV_A_NAME,
  [PAGE_CV_B_SLUG]: PAGE_CV_B_NAME,
  'cv-profile': 'CV Profile',
} as const;

/** Single type of the smoke stack with a media field (avatar). */
export const PROFILE_SLUG = 'cv-profile';

const UUID_SEGMENT = '[0-9a-f-]{36}';

/** URL of an admin edit page for a document of `slug`. */
export const editUrlPattern = (slug: string): RegExp =>
  new RegExp(`/content/${slug}/${UUID_SEGMENT}$`);

/** Sealed sign-in cookie of the web BFF (__Host- prefix: Secure, Path=/, no Domain). */
export const WEB_SESSION_COOKIE_NAME = '__Host-abyss_web_session';

/** Sealed code-step cookie of the web BFF (Max-Age 300). */
export const WEB_TWO_FACTOR_COOKIE_NAME = '__Host-abyss_web_2fa';

/** Body field cms-api reads the human-check token from; mirrors `humanCheckTokenField` of the published constants. */
export const HUMAN_CHECK_TOKEN_FIELD = 'turnstileToken';

/** Any non-empty token: the dev and smoke stacks verify it against Cloudflare's always-pass test secret. */
export const E2E_HUMAN_CHECK_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** `X-Robots-Tag` of every response under `/cv` (public-site PS-5). */
export const CV_NO_INDEX_HEADER = 'noindex, nofollow, noarchive, nosnippet';

/** `Cache-Control` of every response under `/cv` (public-site PS-5). */
export const CV_CACHE_CONTROL = 'private, no-store';

/** The one h1 of the CV not-found page and of the in-page not-found message. */
export const CV_NOT_FOUND_HEADING = 'Page not found';

/** A well-formed `documentId` no CV has. */
export const UNKNOWN_DOCUMENT_ID = '00000000-0000-4000-8000-000000000000';

/** Not a UUID, so the web answers 404 before any read. */
export const MALFORMED_DOCUMENT_ID = 'abc';

/** `errorCode` of the web BFF answers the CV specs check. */
export const BFF_ERROR_CODES = {
  NOT_FOUND: 'BFF_NOT_FOUND',
  SESSION_REQUIRED: 'BFF_SESSION_REQUIRED',
} as const;

/** localStorage key of the web consent choice (`CONSENT_STORAGE_KEY` of apps/web). */
export const CONSENT_STORAGE_KEY = 'abyss_consent';
