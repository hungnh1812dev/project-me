import { timingSafeEqual } from 'node:crypto';

import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { USER_AGENT_HEADER } from '../../../common/constants/Http.constants';
import { UNKNOWN_CLIENT_IP } from '../../../common/constants/Limits.constants';
import { ClientIpResolver } from '../../../common/http/ClientIp.resolver';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import { type IAppConfig } from '../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../config/Config.constants';
import {
  AUDIT_REQUEST_CONTEXT,
  SecurityAuditService,
  type AuditRequestContext,
} from '../application/SecurityAudit.service';
import {
  AUDIT_USER_AGENT_MAX_LENGTH,
  WEB_BFF_PROOF_HEADER,
} from '../domain/SecurityAudit.constants';

const ORIGIN_HEADER = 'origin';
const FIRST_PRINTABLE_CODE = 0x20;
const DELETE_CODE = 0x7f;

function withoutControlCharacters(value: string): string {
  return Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code >= FIRST_PRINTABLE_CODE && code !== DELETE_CODE;
    })
    .join('');
}

function userAgentOf(req: Request): string | null {
  const raw = req.get(USER_AGENT_HEADER);
  return raw === undefined
    ? null
    : withoutControlCharacters(raw).slice(0, AUDIT_USER_AGENT_MAX_LENGTH);
}

/** Constant-time compare; false when either side is missing or the lengths differ (SA-9). */
function isSameSecret(given: string | undefined, secret: string | undefined): boolean {
  if (given === undefined || secret === undefined) return false;
  const givenBytes = Buffer.from(given, 'utf8');
  const secretBytes = Buffer.from(secret, 'utf8');
  return givenBytes.length === secretBytes.length && timingSafeEqual(givenBytes, secretBytes);
}

/**
 * Runs the rest of every request inside its audit context (SA-8): request id,
 * user agent, IP hash and the two origin facts. Keeps no body, query, cookie,
 * token or other header, and never logs the proof.
 */
@Injectable()
export class AuditRequestContextMiddleware implements NestMiddleware {
  private readonly webBffProofSecret: string | undefined;
  private readonly adminOrigins: readonly string[];

  constructor(
    @Inject(AUDIT_REQUEST_CONTEXT) private readonly context: AuditRequestContext,
    private readonly audit: SecurityAuditService,
    private readonly clientIp: ClientIpResolver,
    @Inject(APP_CONFIG) config: IAppConfig,
  ) {
    this.webBffProofSecret = config.secrets.webBffProofSecret;
    this.adminOrigins = config.cors.allowedOrigins;
  }

  use(req: RequestWithId, _res: Response, next: NextFunction): void {
    const ip = this.clientIp.resolve(req);
    const origin = req.get(ORIGIN_HEADER);
    this.context.run(
      {
        requestId: req.requestId ?? null,
        userAgent: userAgentOf(req),
        ipHash: ip === UNKNOWN_CLIENT_IP ? null : this.audit.ipHashOf(ip),
        hasWebBffProof: isSameSecret(req.get(WEB_BFF_PROOF_HEADER), this.webBffProofSecret),
        isAdminOriginHeader: origin !== undefined && this.adminOrigins.includes(origin),
      },
      next,
    );
  }
}
