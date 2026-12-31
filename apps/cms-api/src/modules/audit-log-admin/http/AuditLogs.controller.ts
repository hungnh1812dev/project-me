import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Injectable,
  Post,
  Query,
  Req,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { z } from 'zod';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  ONE_MINUTE_MS,
  RATE_LIMIT_KEY_SOURCES,
  TEN_MINUTES_MS,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { requireOwnerActor } from '../../access';
import { JwtAuthGuard, PASSWORD_MAX_LENGTH, TOTP, type AuthenticatedRequest } from '../../identity';
import {
  auditLogFilterSchema,
  AuditLogsService,
  signInSummaryFilterSchema,
  type AuditLogPage,
  type SignInSummaryPage,
} from '../../security-audit';
import { AuditLogPurgeService } from '../application/AuditLogPurge.service';

const AUDIT_LOGS_ROUTES = {
  ROOT: 'audit-logs',
  PURGE: 'purge',
  SIGN_INS: 'sign-ins',
} as const;

export const AUDIT_LOG_RATE_LIMIT_POLICIES = {
  AUDIT_LOG_LIST: [
    {
      name: 'audit-log-list:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 30,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  AUDIT_LOG_SIGN_INS: [
    {
      name: 'audit-log-sign-ins:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 30,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  /** Each try may test a password and a code: same limits as the backup link. */
  AUDIT_LOG_PURGE: [
    {
      name: 'audit-log-purge:ip',
      keySource: RATE_LIMIT_KEY_SOURCES.IP,
      maxHits: 10,
      windowMs: TEN_MINUTES_MS,
    },
    {
      name: 'audit-log-purge:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 5,
      windowMs: TEN_MINUTES_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

/** `from` and `to` are checked by the service after re-authentication. */
const purgeSchema = z.strictObject({
  from: z.unknown(),
  to: z.unknown(),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: z
    .string()
    .trim()
    .max(TOTP.DIGITS * 2),
});

/**
 * Runs after `JwtAuthGuard` and before the throttle, so a refused non-owner
 * never uses the IP budget of the owner's purge tries.
 */
@Injectable()
class OwnerOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    requireOwnerActor(context.switchToHttp().getRequest<AuthenticatedRequest>().user.actor);
    return true;
  }
}

/** SA-1, SA-2, SA-6: owner-only routes, a hard role check no grant or token can open. */
@Controller(AUDIT_LOGS_ROUTES.ROOT)
export class AuditLogsController {
  constructor(
    private readonly auditLogs: AuditLogsService,
    private readonly purgeService: AuditLogPurgeService,
  ) {}

  @Get()
  @Throttle(AUDIT_LOG_RATE_LIMIT_POLICIES.AUDIT_LOG_LIST)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard, OwnerOnlyGuard)
  list(@Req() req: AuthenticatedRequest, @Query() query: unknown): Promise<AuditLogPage> {
    requireOwnerActor(req.user.actor);
    return this.auditLogs.listPage(parseRequest(auditLogFilterSchema, query));
  }

  @Get(AUDIT_LOGS_ROUTES.SIGN_INS)
  @Throttle(AUDIT_LOG_RATE_LIMIT_POLICIES.AUDIT_LOG_SIGN_INS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard, OwnerOnlyGuard)
  signIns(@Req() req: AuthenticatedRequest, @Query() query: unknown): Promise<SignInSummaryPage> {
    requireOwnerActor(req.user.actor);
    return this.auditLogs.signInSummaryPage(parseRequest(signInSummaryFilterSchema, query));
  }

  @Post(AUDIT_LOGS_ROUTES.PURGE)
  @HttpCode(HttpStatus.OK)
  @Throttle(AUDIT_LOG_RATE_LIMIT_POLICIES.AUDIT_LOG_PURGE)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard, OwnerOnlyGuard)
  purge(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<{ deletedCount: number }> {
    const actor = requireOwnerActor(req.user.actor);
    return this.purgeService.purge(
      { actor, accountDocumentId: req.user.accountId },
      parseRequest(purgeSchema, body),
    );
  }
}
