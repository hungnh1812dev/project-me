// Side-effect imports bring in the ambient types cms-admin files rely on (ImportMeta.env
// and the axios request-config flags). A moved file fails the typecheck with TS2307.
import '../../cms-admin/src/vite-env.d.ts';
import '../../cms-admin/src/features/auth/session/refresh/Auth.interceptor.ts';

import { FOOTER_MOCK } from '../../web/src/apis/server/graphql/mocks/Footer.mock';
import { MODULE_STATUS_MOCK as STATUS_MOCK } from '../../web/src/apis/server/graphql/mocks/ModuleStatus.mock';
import { SIGN_IN_MOCK } from '../../web/src/apis/server/graphql/mocks/SignIn.mock';
import { SITE_HEADER_MOCK } from '../../web/src/apis/server/graphql/mocks/SiteHeader.mock';

/**
 * The only file in the e2e suite that imports from an app's `src`. Specs import
 * these names from here, so a move or rename inside an app changes this file
 * only. Enforced by the `no-restricted-imports` rule in `eslint.config.mjs`.
 */
export { EN_TEXT as ADMIN_COPY } from '../../cms-admin/src/config/locales/en';
export { API_ENDPOINTS, API_ROOT_ENDPOINTS } from '../../cms-admin/src/config/Api.endpoints';
export { API_ERROR_CODES } from '../../cms-admin/src/config/Http.constants';
export {
  APP_ROUTES,
  contentEditPath,
  contentListPath,
  contentNewPath,
} from '../../cms-admin/src/config/App.routes';
export {
  CONTENT_LIST_PAGE_SIZE,
  PRESENCE_HEARTBEAT_MS,
} from '../../cms-admin/src/features/content/Content.constants';

/** Server presence expiry after the last beat: canonical-values "Presence" (cms-api `PRESENCE_TTL_MS`). */
export const PRESENCE_TTL_MS = 150_000;
export { SITE_CONTROL_TEXT } from '../../web/src/config/fallback/LastResort.constants';
export { RICHTEXT_GALLERY_MAX_IMAGES } from '../../web/src/config/security/Security.constants';
export {
  MAX_FILES_PER_BATCH,
  MAX_PARALLEL_UPLOADS,
  MEDIA_ALT_MAX_LENGTH,
  MEDIA_DEFAULT_PAGE_SIZE,
  MEDIA_MAX_BYTES_BY_KIND,
} from '../../cms-admin/src/features/media/Media.constants';

const { twoFactor } = SIGN_IN_MOCK.signInText;

/**
 * The web text on the stacks: the web mocks are the text (WEB-5). Plural and `{name}` placeholders
 * stay as written; the spec that needs one fills it. A field cms-api serves for real is read from the stack.
 */
export const WEB_COPY = {
  session: {
    signIn: SITE_HEADER_MOCK.header.author.btnLoginText,
    signOut: SITE_HEADER_MOCK.header.author.btnLogoutText,
    signOutFailed: SIGN_IN_MOCK.signInText.signOutFailed,
  },
  login: {
    ...SIGN_IN_MOCK.signInText,
    twoFactor: {
      ...twoFactor,
      errors: { invalidCode: twoFactor.invalidCode },
    },
  },
  footer: FOOTER_MOCK.footerText,
  status: {
    checkAgain: STATUS_MOCK.statusText.checkAgain,
    state: { ok: STATUS_MOCK.statusText.stateOk },
  },
} as const;
