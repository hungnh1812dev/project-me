import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Injectable,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
  type CanActivate,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  ONE_MINUTE_MS,
  RATE_LIMIT_KEY_SOURCES,
  TEN_MINUTES_MS,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { pageQuerySchema } from '../../../common/validation/SharedSchemas.rules';
import {
  PermissionAction,
  PermissionGuard,
  requireAccountActor,
  RequirePermission,
  REVIEWER_SETTINGS_SUBJECT,
} from '../../access';
import { HUMAN_CHECK_FORMS, RequireHumanCheck, withoutTurnstileToken } from '../../human-check';
import { JwtAuthGuard, type AuthenticatedRequest } from '../../identity';
import { ReviewerAccessService } from '../application/ReviewerAccess.service';
import { REVIEWER_PASS_COOKIE, REVIEWER_PASS_TTL_MS } from '../domain/Reviewer.constants';
import type {
  CreatedReviewerSessionView,
  ReviewerEntryStatusView,
  ReviewerSessionPage,
  ReviewerStatusView,
} from '../domain/ReviewerAdmission.rules';
import { createReviewerSessionSchema, reviewerSettingsSchema } from './Reviewer.requests';

/** SPEC §9 reviewer. */
export const REVIEWER_ROUTES = {
  ROOT: 'reviewer',
  STATUS: 'status',
  SESSIONS: 'sessions',
  SETTINGS: 'settings',
  PASS: 'pass',
  PASS_TOKEN: 'pass/token',
} as const;

/** Write routes that need no session: `App.setup.ts` caps their bodies lower (D28 point 2). */
export const REVIEWER_PUBLIC_WRITE_PATHS: readonly string[] = [
  `${REVIEWER_ROUTES.ROOT}/${REVIEWER_ROUTES.SESSIONS}`,
  `${REVIEWER_ROUTES.ROOT}/${REVIEWER_ROUTES.PASS}`,
  `${REVIEWER_ROUTES.ROOT}/${REVIEWER_ROUTES.PASS_TOKEN}`,
];

/** Host-only (no `domain`) and on the reviewer routes only: the pass is never sent to `/auth/*` (D14). */
const REVIEWER_PASS_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: REVIEWER_PASS_COOKIE.HTTP_ONLY,
  secure: REVIEWER_PASS_COOKIE.SECURE,
  sameSite: REVIEWER_PASS_COOKIE.SAME_SITE,
  path: `/${API_PREFIX}/${REVIEWER_ROUTES.ROOT}`,
};

export function setReviewerPassCookie(res: Response, passValue: string): void {
  res.cookie(REVIEWER_PASS_COOKIE.NAME, passValue, {
    ...REVIEWER_PASS_COOKIE_OPTIONS,
    maxAge: REVIEWER_PASS_TTL_MS,
  });
}

export function clearReviewerPassCookie(res: Response): void {
  res.clearCookie(REVIEWER_PASS_COOKIE.NAME, REVIEWER_PASS_COOKIE_OPTIONS);
}

export function reviewerPassOf(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REVIEWER_PASS_COOKIE.NAME];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export const REVIEWER_RATE_LIMIT_POLICIES = {
  /** `GET /reviewer/status`: public, one small read. In memory. */
  REVIEWER_STATUS: [
    {
      name: 'reviewer-status:ip',
      keySource: RATE_LIMIT_KEY_SOURCES.IP,
      maxHits: 120,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  /**
   * `POST /reviewer/sessions`: bounds Turnstile calls and body parsing
   * per IP. The binding admission rules live in the DB.
   */
  REVIEWER_SESSION_ATTEMPTS: [
    {
      name: 'reviewer-session:ip',
      keySource: RATE_LIMIT_KEY_SOURCES.IP,
      maxHits: 20,
      windowMs: TEN_MINUTES_MS,
    },
  ],
  /** `POST /reviewer/pass/token` and `DELETE /reviewer/pass`: a renewal every ~14 min per reviewer. In memory. */
  REVIEWER_PASS: [
    {
      name: 'reviewer-pass:ip',
      keySource: RATE_LIMIT_KEY_SOURCES.IP,
      maxHits: 60,
      windowMs: ONE_MINUTE_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

/** Answers `404 REVIEWER_FEATURE_OFF` before the human check and authentication, so a switched-off server calls nobody and reads nothing (D2a). */
@Injectable()
export class ReviewerFeatureGuard implements CanActivate {
  constructor(private readonly reviewer: ReviewerAccessService) {}

  canActivate(): boolean {
    this.reviewer.assertFeatureOn();
    return true;
  }
}

/**
 * SPEC §9 reviewer. `status` and `sessions` (POST) are public: the
 * visitor has no account yet. The owner routes need a JWT session and the
 * `reviewer_settings` permission (owner only by default).
 */
@Controller(REVIEWER_ROUTES.ROOT)
export class ReviewerController {
  constructor(
    private readonly reviewer: ReviewerAccessService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  @Get(REVIEWER_ROUTES.STATUS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(REVIEWER_RATE_LIMIT_POLICIES.REVIEWER_STATUS)
  status(): Promise<ReviewerEntryStatusView> {
    return this.reviewer.status();
  }

  /**
   * 201 with a 15-minute access token in the body and the 48 h pass in its
   * cookie. Guards run bottom to top: the IP rate limit, the deploy switch,
   * then the human check (D25).
   */
  @Post(REVIEWER_ROUTES.SESSIONS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequireHumanCheck(HUMAN_CHECK_FORMS.REVIEWER_ENTER)
  @UseGuards(ReviewerFeatureGuard)
  @Throttle(REVIEWER_RATE_LIMIT_POLICIES.REVIEWER_SESSION_ATTEMPTS)
  async createSession(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<CreatedReviewerSessionView> {
    const input = withoutTurnstileToken(parseRequest(createReviewerSessionSchema, body));
    const meta = clientMetaOf(this.clientIp, req);
    const { passValue, ...view } = await this.reviewer.createSession(
      input,
      meta.ip,
      meta.userAgent,
      reviewerPassOf(req),
    );
    setReviewerPassCookie(res, passValue);
    return view;
  }

  @Get(REVIEWER_ROUTES.SESSIONS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(ReviewerFeatureGuard, JwtAuthGuard, PermissionGuard)
  @RequirePermission({
    action: PermissionAction.read,
    subject: REVIEWER_SETTINGS_SUBJECT,
  })
  listSessions(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ): Promise<ReviewerSessionPage> {
    requireAccountActor(req.user.actor);
    return this.reviewer.listSessions(parseRequest(pageQuerySchema, query));
  }

  @Put(REVIEWER_ROUTES.SETTINGS)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(ReviewerFeatureGuard, JwtAuthGuard, PermissionGuard)
  @RequirePermission({
    action: PermissionAction.update,
    subject: REVIEWER_SETTINGS_SUBJECT,
  })
  updateSettings(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ReviewerStatusView> {
    return this.reviewer.updateSettings(
      requireAccountActor(req.user.actor),
      parseRequest(reviewerSettingsSchema, body),
    );
  }
}
