import {
  Controller,
  Delete,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { DomainError } from '../../../common/errors/Domain.errors';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { AllowedOriginGuard, AUTH_ERROR_CODES } from '../../identity';
import { ReviewerAccessService } from '../application/ReviewerAccess.service';
import { REVIEWER_ERROR_CODES } from '../domain/Reviewer.constants';
import type { CreatedReviewerSessionView } from '../domain/ReviewerAdmission.rules';
import {
  clearReviewerPassCookie,
  REVIEWER_RATE_LIMIT_POLICIES,
  REVIEWER_ROUTES,
  ReviewerFeatureGuard,
  reviewerPassOf,
} from './Reviewer.controller';
import { markValidReviewerPass } from './ReviewerActivity.middleware';

/**
 * The pass routes (RV-3): they read the pass cookie, so each runs the IP rate
 * limit, the deploy switch, then the `Origin` check (D14), before any cookie or
 * database read (guards run bottom to top).
 * Any pass refusal answers `401 REVIEWER_PASS_INVALID` (a renewal of an idle pass:
 * `401 REVIEWER_SESSION_IDLE`) and clears the cookie.
 */
@Controller(REVIEWER_ROUTES.ROOT)
export class ReviewerPassController {
  constructor(
    private readonly reviewer: ReviewerAccessService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  @Post(REVIEWER_ROUTES.PASS_TOKEN)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(ReviewerFeatureGuard, AllowedOriginGuard)
  @Throttle(REVIEWER_RATE_LIMIT_POLICIES.REVIEWER_PASS)
  async renewToken(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreatedReviewerSessionView> {
    const meta = clientMetaOf(this.clientIp, req);
    const { reviewerSessionId, reviewerAccountId, ...view } = await this.clearingPassOnRefusal(
      res,
      () => this.reviewer.renewToken(reviewerPassOf(req), meta.ip, meta.userAgent),
    );
    markValidReviewerPass(req, { sessionId: reviewerSessionId, accountId: reviewerAccountId });
    return view;
  }

  @Delete(REVIEWER_ROUTES.PASS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(ReviewerFeatureGuard, AllowedOriginGuard)
  @Throttle(REVIEWER_RATE_LIMIT_POLICIES.REVIEWER_PASS)
  async leave(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const meta = clientMetaOf(this.clientIp, req);
    await this.clearingPassOnRefusal(res, () =>
      this.reviewer.leave(reviewerPassOf(req), meta.ip, meta.userAgent),
    );
    clearReviewerPassCookie(res);
  }

  private async clearingPassOnRefusal<T>(res: Response, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isPassRefusal(error)) clearReviewerPassCookie(res);
      throw error;
    }
  }
}

function isPassRefusal(error: unknown): boolean {
  return (
    error instanceof DomainError &&
    (error.errorCode === REVIEWER_ERROR_CODES.PASS_INVALID ||
      error.errorCode === AUTH_ERROR_CODES.REVIEWER_SESSION_IDLE)
  );
}
