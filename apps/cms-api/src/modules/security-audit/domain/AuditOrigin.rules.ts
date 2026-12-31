import type { AuditActor, AuditRequestSnapshot, AuditRowContext } from './AuditActor.rules';
import { AUDIT_ORIGINS, type AuditOrigin } from './SecurityAudit.constants';

/** A job or CLI row: no request, so no request id, user agent or IP hash. */
export const SYSTEM_AUDIT_ROW_CONTEXT: AuditRowContext = {
  requestId: null,
  origin: AUDIT_ORIGINS.SYSTEM,
  userAgent: null,
  ipHash: null,
};

/**
 * SA-9, first rule that fits: web proof, API token actor, admin `Origin`
 * header, else api. The actor is known only after the guards, so the origin
 * is decided here at write time.
 */
export function auditOriginOf(snapshot: AuditRequestSnapshot, actor: AuditActor): AuditOrigin {
  if (snapshot.hasWebBffProof) return AUDIT_ORIGINS.WEB;
  if (actor.type === 'api_token') return AUDIT_ORIGINS.API;
  if (snapshot.isAdminOriginHeader) return AUDIT_ORIGINS.ADMIN;
  return AUDIT_ORIGINS.API;
}

/** The context columns of a row: `system` when no request is running (SA-8). */
export function auditRowContextOf(
  snapshot: AuditRequestSnapshot | undefined,
  actor: AuditActor,
): AuditRowContext {
  if (snapshot === undefined) return SYSTEM_AUDIT_ROW_CONTEXT;
  return {
    requestId: snapshot.requestId,
    origin: auditOriginOf(snapshot, actor),
    userAgent: snapshot.userAgent,
    ipHash: snapshot.ipHash,
  };
}
