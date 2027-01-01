import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { e2eEnv } from './E2e.env';

/** A 1x1 PNG, used as the file URL so the preview really loads. */
const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG_BYTES = 68;
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const SMOKE_HOST_SUFFIX = '.localhost';

/** Only a stack served on `*.localhost` is a smoke stack; never touch another one. */
function assertSmokeStack(): void {
  const { hostname } = new URL(e2eEnv.apiBaseUrl);
  if (!hostname.endsWith(SMOKE_HOST_SUFFIX)) {
    throw new Error(`refusing to run SQL: ${hostname} does not end with ${SMOKE_HOST_SUFFIX}`);
  }
}

function runSql(statement: string): void {
  querySql(statement);
}

function querySql(statement: string): string {
  assertSmokeStack();
  return execFileSync('docker', [
    'exec',
    e2eEnv.dbContainer,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    e2eEnv.dbUser,
    '-d',
    e2eEnv.dbName,
    '-t',
    '-A',
    '-c',
    statement,
  ]).toString();
}

const SNAPSHOT_SCRIPT = fileURLToPath(new URL('../../../scripts/e2e-snapshot.sh', import.meta.url));

/**
 * Puts the database (and the dev stack's media folder) back to the run snapshot taken by
 * scripts/e2e-snapshot.sh when the run started. Fails if no snapshot exists.
 */
export function restoreSnapshotScript(): void {
  assertSmokeStack();
  execFileSync('bash', [SNAPSHOT_SCRIPT, 'restore'], { stdio: 'inherit' });
}

const SEED_CONTENT_SCRIPT = fileURLToPath(
  new URL('../../../scripts/smoke/SeedContent.mjs', import.meta.url),
);

/** Writes the sample content the smoke stack seeds (one JSON file per document) into `directory`. */
export function writeSeedContentFiles(directory: string): void {
  execFileSync('node', [SEED_CONTENT_SCRIPT, directory]);
}

const SAFE_EMAIL = /^[A-Za-z0-9._@+-]+$/;

/** Refresh tokens of the account that are neither revoked nor expired. */
export function countActiveRefreshTokens(email: string): number {
  if (!SAFE_EMAIL.test(email)) throw new Error(`unsafe email: ${email}`);
  const count = querySql(
    `SELECT count(*) FROM refresh_tokens rt JOIN accounts a ON a.id = rt.account_id WHERE a.email = '${email}' AND rt.revoked_at IS NULL AND rt.expires_at > now();`,
  );
  return Number(count.trim());
}

export interface RefreshTokenMode {
  rememberMe: boolean;
  hoursAhead: number;
}

/** Mode and remaining lifetime of the account's newest refresh token row. */
export function newestRefreshTokenMode(email: string): RefreshTokenMode {
  if (!SAFE_EMAIL.test(email)) throw new Error(`unsafe email: ${email}`);
  const row = querySql(
    `SELECT rt.remember_me, extract(epoch FROM (rt.expires_at - now())) / 3600 FROM refresh_tokens rt JOIN accounts a ON a.id = rt.account_id WHERE a.email = '${email}' ORDER BY rt.created_at DESC LIMIT 1;`,
  ).trim();
  const [flag, hours] = row.split('|');
  return { rememberMe: flag === 't', hoursAhead: Number(hours) };
}

const SAFE_ACTION = /^[a-z_.]+$/;

export interface AuditRowRecord {
  readonly id: number;
  readonly action: string;
  readonly authMethod: string | null;
  readonly failureReason: string | null;
  readonly requestId: string | null;
  readonly origin: string | null;
  readonly userAgent: string | null;
  readonly ip: string | null;
  readonly ipHash: string | null;
  readonly changes: { field: string; before: unknown; after: unknown }[] | null;
  readonly metadata: Record<string, unknown> | null;
}

/** Newest `audit_logs` id (0 when the table is empty): a spec reads the rows written after it. */
export function newestAuditRowId(): number {
  return Number(querySql('SELECT coalesce(max(id), 0) FROM audit_logs;').trim());
}

/** The row count of `audit_logs`. */
export function countAuditRows(): number {
  return Number(querySql('SELECT count(*) FROM audit_logs;').trim());
}

/** Audit rows written after `afterId` (oldest first), with the request-context columns, `changes` and metadata; `action` narrows them. */
export function readAuditRowsAfter(afterId: number, action?: string): AuditRowRecord[] {
  if (!Number.isInteger(afterId)) throw new Error(`unsafe id: ${afterId}`);
  if (action !== undefined && !SAFE_ACTION.test(action))
    throw new Error(`unsafe action: ${action}`);
  const actionFilter = action === undefined ? '' : `AND action = '${action}'`;
  const rows = querySql(
    `SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.id), '[]'::json) FROM (SELECT id::int AS id, action, auth_method AS "authMethod", failure_reason AS "failureReason", request_id AS "requestId", origin, user_agent AS "userAgent", ip, ip_hash AS "ipHash", changes, metadata FROM audit_logs WHERE id > ${afterId} ${actionFilter}) t;`,
  );
  return JSON.parse(rows.trim()) as AuditRowRecord[];
}

export interface PastAuditRow {
  readonly action: string;
  readonly daysAgo: number;
  /** `metadata.status` of a `reviewer.request` row. */
  readonly status?: number;
}

/** Inserts audit rows at noon UTC of past days, all with the text `marker` as subject, target and metadata. */
export function insertPastAuditRows(marker: string, rows: readonly PastAuditRow[]): void {
  if (!SAFE_NAME.test(marker)) throw new Error(`unsafe marker: ${marker}`);
  const values = rows.map(({ action, daysAgo, status }) => {
    if (!SAFE_ACTION.test(action)) throw new Error(`unsafe action: ${action}`);
    if (!Number.isInteger(daysAgo) || !Number.isInteger(status ?? 0)) {
      throw new Error(`unsafe row: ${action}`);
    }
    const metadata = JSON.stringify({ note: marker, ...(status === undefined ? {} : { status }) });
    return `('system', '${action}', '${marker}', '${marker}', '${metadata}', (date_trunc('day', now() AT TIME ZONE 'UTC') - interval '${daysAgo} days' + interval '12 hours') AT TIME ZONE 'UTC')`;
  });
  runSql(
    `INSERT INTO audit_logs (actor_type, action, subject, target_id, metadata, created_at) VALUES ${values.join(', ')};`,
  );
}

export function deleteAuditRowsMarked(marker: string): void {
  if (!SAFE_NAME.test(marker)) throw new Error(`unsafe marker: ${marker}`);
  runSql(`DELETE FROM audit_logs WHERE subject = '${marker}';`);
}

/** The reviewer endpoint allows one session per IP per 10 minutes. */
export function clearReviewerSessions(): void {
  runSql('DELETE FROM reviewer_sessions');
}

const SAFE_DOCUMENT_ID = /^[0-9a-f-]{36}$/i;

/** Moves a reviewer session's last activity into the past, so its idle length (RV-16) has run out without a real wait. */
export function shiftReviewerSessionActivity(sessionDocumentId: string, secondsBack: number): void {
  if (!SAFE_DOCUMENT_ID.test(sessionDocumentId)) {
    throw new Error(`unsafe session id: ${sessionDocumentId}`);
  }
  if (!Number.isInteger(secondsBack) || secondsBack < 0) {
    throw new Error(`unsafe shift: ${secondsBack}`);
  }
  runSql(
    `UPDATE reviewer_sessions SET last_active_at = now() - interval '${secondsBack} seconds' WHERE account_id = (SELECT id FROM accounts WHERE document_id = '${sessionDocumentId}');`,
  );
}

export interface ReviewerSessionTimes {
  readonly lastActiveAt: number;
  readonly endedAt: number | null;
  readonly seatReleasedAt: number | null;
  readonly endReason: string | null;
  readonly idleEndRows: number;
  readonly idleEndedBy: string | null;
}

/** Reads a reviewer session's times (epoch seconds), `end_reason` and its `reviewer.idle_end` rows (their `reviewerSessionId` is the account document id), found by that id. */
export function readReviewerSession(sessionDocumentId: string): ReviewerSessionTimes {
  if (!SAFE_DOCUMENT_ID.test(sessionDocumentId)) {
    throw new Error(`unsafe session id: ${sessionDocumentId}`);
  }
  const row = querySql(
    `SELECT row_to_json(t) FROM (SELECT extract(epoch FROM s.last_active_at)::float8 AS "lastActiveAt", extract(epoch FROM s.ended_at)::float8 AS "endedAt", extract(epoch FROM s.seat_released_at)::float8 AS "seatReleasedAt", s.end_reason AS "endReason", (SELECT count(*) FROM audit_logs l WHERE l.action = 'reviewer.idle_end' AND (l.metadata->>'reviewerSessionId') = '${sessionDocumentId}')::int AS "idleEndRows", (SELECT l.metadata->>'endedBy' FROM audit_logs l WHERE l.action = 'reviewer.idle_end' AND (l.metadata->>'reviewerSessionId') = '${sessionDocumentId}' LIMIT 1) AS "idleEndedBy" FROM reviewer_sessions s WHERE s.account_id = (SELECT id FROM accounts WHERE document_id = '${sessionDocumentId}')) t;`,
  );
  return JSON.parse(row.trim()) as ReviewerSessionTimes;
}

/**
 * Inserts library rows straight into the smoke database. The smoke stack runs
 * cms-api with dummy Cloudinary credentials, so real uploads cannot succeed
 * there; image rows get a thumbnail like real Cloudinary uploads; everything
 * after the upload (list, attach, in-use) is real.
 */
export function insertLibraryFiles(fileNames: string[], mimeType = 'image/png'): void {
  for (const name of fileNames) {
    if (!SAFE_NAME.test(name)) throw new Error(`unsafe file name: ${name}`);
  }
  const thumbnail = mimeType.startsWith('image/') ? `'${PNG_DATA_URL}'` : 'NULL';
  const values = fileNames
    .map(
      (name) =>
        `(gen_random_uuid(), '${name}', '${mimeType}', ${PNG_BYTES}, 1, 1, 'e2e/${name}', md5('${name}') || md5('${name}'), '${PNG_DATA_URL}', ${thumbnail}, 'cloudinary')`,
    )
    .join(', ');
  runSql(
    `INSERT INTO file_library (document_id, file_name, mime_type, size, width, height, storage_key, sha256, url, thumbnail_url, provider) VALUES ${values};`,
  );
}
