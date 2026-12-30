import type { ActorContext, ActorKind } from '../../access';
import type {
  AuditAction,
  AuditAuthMethod,
  AuditFailureReason,
  AuditOrigin,
} from './SecurityAudit.constants';

/** Who did it. `accountId` null: a sign-in attempt for an unknown email. */
export type AuditActor =
  | { readonly type: 'account'; readonly accountId: number | null }
  | {
      readonly type: 'api_token';
      /** The token's creator (`actor_id`). */
      readonly accountId: number;
      readonly tokenId: number;
    }
  | { readonly type: 'system' };

/** Names, ids, counts and flags only: never a field value or a secret (D15). */
export type AuditMetadataValue = string | number | boolean | null | readonly string[];

export type AuditMetadata = Readonly<Record<string, AuditMetadataValue>>;

/** One changed field of a security-relevant write; a value not stored is `redacted` (SA-13). */
export interface AuditChange {
  readonly field: string;
  readonly before: AuditMetadataValue;
  readonly after: AuditMetadataValue;
}

/** The request the row belongs to, taken from the request context and never from a caller (SA-8). */
export interface AuditRowContext {
  readonly requestId: string | null;
  readonly origin: AuditOrigin | null;
  readonly userAgent: string | null;
  /** Keyed hash of the client IP, never the IP (SA-10). */
  readonly ipHash: string | null;
}

/** What the request context middleware keeps for one request; the origin is decided at write time (SA-8, SA-9). */
export interface AuditRequestSnapshot {
  readonly requestId: string | null;
  readonly userAgent: string | null;
  readonly ipHash: string | null;
  /** The web BFF proof header matched `WEB_BFF_PROOF_SECRET` (SA-15). */
  readonly hasWebBffProof: boolean;
  /** The `Origin` header equals `ADMIN_ORIGIN`; a browser sets it, a script can copy it. */
  readonly isAdminOriginHeader: boolean;
}

export interface AuditEntry {
  readonly actor: AuditActor;
  readonly action: AuditAction;
  /** The system subject or content type slug acted on; null for sign-in and self-service events. */
  readonly subject?: string | null | undefined;
  /** `document_id` of the target (account or role), never an internal id. */
  readonly targetId?: string | null | undefined;
  readonly metadata?: AuditMetadata | undefined;
  readonly ip?: string | null | undefined;
  readonly authMethod?: AuditAuthMethod | undefined;
  readonly failureReason?: AuditFailureReason | undefined;
  readonly changes?: readonly AuditChange[] | undefined;
}

type AuditActorOf<A extends ActorContext> = (actor: A) => AuditActor;

/** One mapping per actor kind, no default. Reviewers and anonymous are audited as accounts. */
const AUDIT_ACTORS: {
  [K in ActorKind]: AuditActorOf<Extract<ActorContext, { kind: K }>>;
} = {
  api_token: (actor) => ({
    type: 'api_token',
    accountId: actor.accountId,
    tokenId: actor.tokenId,
  }),
  account: (actor) => ({ type: 'account', accountId: actor.accountId }),
  reviewer: (actor) => ({ type: 'account', accountId: actor.accountId }),
  anonymous: () => ({ type: 'account', accountId: null }),
};

/** The audit actor of an authenticated request. */
export function auditActorOf(actor: ActorContext): AuditActor {
  return (AUDIT_ACTORS[actor.kind] as AuditActorOf<ActorContext>)(actor);
}

/**
 * An account acting on itself (sign-in, password, 2FA); null for a sign-in
 * attempt with an unknown email.
 */
export function selfActor(accountId: number | null): AuditActor {
  return { type: 'account', accountId };
}
