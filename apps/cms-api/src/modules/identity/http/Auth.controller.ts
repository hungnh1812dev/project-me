import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import { Throttle, ThrottleAccount, ThrottleIp } from '../../../common/guards/Throttle.guard';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { type ClientMeta } from '../../../common/types/ClientMeta.entity';
import { documentIdSchema } from '../../../common/validation/SharedSchemas.rules';
import {
  AccessPolicyService,
  MEDIA_SUBJECT,
  PermissionAction,
  PermissionGuard,
  requireAccountActor,
  RequirePermission,
  ReviewerReadable,
} from '../../access';
import {
  HUMAN_CHECK_FORMS,
  RequireHumanCheck,
  turnstileTokenSchema,
  withoutTurnstileToken,
} from '../../human-check';
import { AccountAvatarService } from '../application/account/AccountAvatar.service';
import {
  AuthService,
  type AccountProfile,
  type CurrentAccountProfile,
  type ReviewerProfile,
} from '../application/Auth.service';
import {
  AUTH_ERROR_CODES,
  AUTH_ERROR_MESSAGES,
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  REFRESH_TOKEN_TTL_MS,
} from '../domain/Identity.constants';
import { invalidRefreshToken } from '../domain/Identity.errors';
import { AllowedOriginGuard } from './AllowedOrigin.guard';
import { BlockedSignInFilter } from './BlockedSignIn.filter';
import {
  AUTH_ROUTES,
  IDENTITY_RATE_LIMIT_POLICIES,
  REFRESH_COOKIE,
  REFRESH_COOKIE_OPTIONS,
} from './IdentityHttp.constants';
import { JwtAuthGuard, type AuthenticatedRequest } from './Jwt.strategy';

/**
 * `POST /auth/login` body. Shape checks only: the email format is not
 * validated (an unknown email simply fails like a wrong password), and the
 * password cap keeps Argon2id cost bounded.
 */
const loginRequestSchema = z.object({
  email: z.string().trim().min(1).max(EMAIL_MAX_LENGTH),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  rememberMe: z.boolean().optional(),
  turnstileToken: turnstileTokenSchema.optional(),
});

/** `PATCH /auth/me` body: the public id of a File Library image, or `null` to remove. */
const updateOwnProfileSchema = z.strictObject({ avatarMediaId: documentIdSchema.nullable() });

export interface AccessTokenResponse {
  accessToken: string;
}

export interface TwoFactorRequiredResponse {
  requires2FA: true;
  tempToken: string;
  methods: readonly string[];
}

function refreshCookieOf(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE.NAME];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Sets the refresh cookie of a new session (login, 2FA verify, refresh).
 * Remembered: persistent for the token lifetime. Otherwise a browser-session
 * cookie (no `Max-Age`/`Expires`); the server expiry bounds it at 12 h (D22).
 */
export function setRefreshCookie(res: Response, token: string, rememberMe: boolean): void {
  res.cookie(
    REFRESH_COOKIE.NAME,
    token,
    rememberMe
      ? { ...REFRESH_COOKIE_OPTIONS, maxAge: REFRESH_TOKEN_TTL_MS }
      : REFRESH_COOKIE_OPTIONS,
  );
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE.NAME, REFRESH_COOKIE_OPTIONS);
}

/** A 401 from the use case, or from a guard in front of it. */
function isRefusedRefresh(error: unknown): boolean {
  return (
    error instanceof UnauthorizedException ||
    (error instanceof DomainError && error.kind === DOMAIN_ERROR_KINDS.UNAUTHENTICATED)
  );
}

/**
 * SPEC §9 auth endpoints. There is no register route (invite-only), so
 * `POST /auth/register` is a plain 404. The refresh cookie is read only by
 * `refresh` and `logout` (D14), both behind the Origin allowlist.
 */
@Controller(AUTH_ROUTES.ROOT)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly clientIp: ClientIpResolver,
    private readonly access: AccessPolicyService,
    private readonly avatars: AccountAvatarService,
  ) {}

  @Post(AUTH_ROUTES.LOGIN)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseFilters(BlockedSignInFilter)
  @ThrottleAccount(IDENTITY_RATE_LIMIT_POLICIES.LOGIN)
  @RequireHumanCheck(HUMAN_CHECK_FORMS.LOGIN)
  @ThrottleIp(IDENTITY_RATE_LIMIT_POLICIES.LOGIN)
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponse | TwoFactorRequiredResponse> {
    const parsed = loginRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        errorCode: AUTH_ERROR_CODES.INVALID_REQUEST,
        message: AUTH_ERROR_MESSAGES.INVALID_REQUEST,
      });
    }

    const loginOutcome = await this.auth.login(
      { ...withoutTurnstileToken(parsed.data), rememberMe: parsed.data.rememberMe ?? false },
      this.clientMeta(req),
    );
    if (loginOutcome.kind === 'two-factor') {
      return {
        requires2FA: true,
        tempToken: loginOutcome.tempToken,
        methods: loginOutcome.methods,
      };
    }
    setRefreshCookie(res, loginOutcome.refreshToken, loginOutcome.rememberMe);
    return { accessToken: loginOutcome.accessToken };
  }

  @Post(AUTH_ROUTES.REFRESH)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(AllowedOriginGuard)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.REFRESH)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponse> {
    const rawToken = refreshCookieOf(req);
    if (rawToken === undefined) throw invalidRefreshToken();
    try {
      const tokens = await this.auth.refresh(rawToken, this.clientMeta(req));
      // Grace: no new token, the cookie keeps the successor.
      if (tokens.refreshToken !== undefined) {
        setRefreshCookie(res, tokens.refreshToken, tokens.rememberMe);
      }
      return { accessToken: tokens.accessToken };
    } catch (error) {
      // A refused token is dead for good: drop it from the browser too.
      if (isRefusedRefresh(error)) clearRefreshCookie(res);
      throw error;
    }
  }

  @Post(AUTH_ROUTES.LOGOUT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AllowedOriginGuard)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(refreshCookieOf(req));
    clearRefreshCookie(res);
  }

  @Get(AUTH_ROUTES.ME)
  @ReviewerReadable()
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: AuthenticatedRequest): Promise<CurrentAccountProfile | ReviewerProfile> {
    switch (req.user.actor.kind) {
      case 'reviewer':
        return this.auth.reviewerMe(req.user.accountId);
      case 'account':
        return this.withPermissions(await this.auth.me(req.user.accountId), req);
      default:
        throw new DomainError({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN });
    }
  }

  @Patch(AUTH_ROUTES.ME)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission({ action: PermissionAction.read, subject: MEDIA_SUBJECT })
  async updateMe(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<CurrentAccountProfile> {
    const { avatarMediaId } = parseRequest(updateOwnProfileSchema, body);
    const profile = await this.avatars.setAvatar(req.user, avatarMediaId);
    return this.withPermissions(profile, req);
  }

  private async withPermissions(
    profile: AccountProfile,
    req: AuthenticatedRequest,
  ): Promise<CurrentAccountProfile> {
    const { evaluator } = await this.access.policy();
    return {
      ...profile,
      permissions: evaluator.effectivePermissions(req.user.actor),
      rolePermissions: this.access.ownRolePermissionsOf(requireAccountActor(req.user.actor)),
    };
  }

  private clientMeta(req: Request): ClientMeta {
    return clientMetaOf(this.clientIp, req);
  }
}
