import { ACCESS_COPY } from './Access';
import { AUDIT_LOGS_COPY } from './AuditLogs';
import { BACKUPS_COPY } from './Backups';
import { APP_COPY, COMMON_COPY, NAV_COPY, PASSWORD_COPY, SESSION_COPY } from './Common';
import { CONTENT_COPY } from './Content';
import { LOGIN_COPY } from './Login';
import { MEDIA_COPY } from './Media';
import { PAGE_METADATA_COPY } from './PageMetadata';
import { REVIEWER_COPY } from './Reviewer';
import { SCHEMA_BUILDER_COPY } from './SchemaBuilder';
import { SCHEMA_DELETE_COPY } from './SchemaDelete';
import { SECURITY_COPY } from './Security';
import { SETUP_COPY } from './Setup';
import { PAGE_COPY, STATUS_COPY } from './Status';

/** User-facing English text as one tree, for tests and e2e; product code loads one screen at a time through `@config/locales`. */
export const EN_TEXT = {
  common: COMMON_COPY,
  app: APP_COPY,
  session: SESSION_COPY,
  login: LOGIN_COPY,
  setup: SETUP_COPY,
  password: PASSWORD_COPY,
  security: SECURITY_COPY,
  access: { nav: NAV_COPY, ...ACCESS_COPY },
  reviewer: REVIEWER_COPY,
  page: PAGE_COPY,
  status: STATUS_COPY,
  media: MEDIA_COPY,
  content: { ...CONTENT_COPY, pageMetadata: PAGE_METADATA_COPY },
  backups: BACKUPS_COPY,
  auditLogs: AUDIT_LOGS_COPY,
  schemaBuilder: SCHEMA_BUILDER_COPY,
  schemaDelete: SCHEMA_DELETE_COPY,
} as const;
