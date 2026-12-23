import {
  BadRequestException,
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { type z } from 'zod';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle, ThrottleAccount, ThrottleIp } from '../../../common/guards/Throttle.guard';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { requireAccountActor } from '../../access';
import { HUMAN_CHECK_FORMS, RequireHumanCheck, withoutTurnstileToken } from '../../human-check';
import { PasswordService } from '../application/account/Password.service';
import { AUTH_ERROR_CODES, AUTH_ERROR_MESSAGES } from '../domain/Identity.constants';
import { IDENTITY_RATE_LIMIT_POLICIES, PASSWORD_ROUTES } from './IdentityHttp.constants';
import { JwtAuthGuard, type AuthenticatedRequest } from './Jwt.strategy';
import {
  changePasswordSchema,
  requestOtpSchema,
  resetPasswordSchema,
  setPasswordSchema,
} from './Password.requests';

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException({
      errorCode: AUTH_ERROR_CODES.INVALID_REQUEST,
      message: AUTH_ERROR_MESSAGES.INVALID_PASSWORD_REQUEST,
    });
  }
  return parsed.data;
}

/**
 * SPEC §9 password endpoints. None of them signs the user in: after a
 * reset, set or change every session is gone and the user logs in again.
 */
@Controller(PASSWORD_ROUTES.ROOT)
export class PasswordController {
  constructor(
    private readonly passwords: PasswordService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  /** Always 202 with an empty body, known email or not (D8). */
  @Post(PASSWORD_ROUTES.REQUEST_OTP)
  @HttpCode(HttpStatus.ACCEPTED)
  @ThrottleAccount(IDENTITY_RATE_LIMIT_POLICIES.OTP_REQUEST)
  @RequireHumanCheck(HUMAN_CHECK_FORMS.PASSWORD_RESET)
  @ThrottleIp(IDENTITY_RATE_LIMIT_POLICIES.OTP_REQUEST)
  requestOtp(@Body() body: unknown, @Req() req: Request): void {
    this.passwords.requestOtp(
      parseBody(requestOtpSchema, body).email,
      clientMetaOf(this.clientIp, req),
    );
  }

  @Post(PASSWORD_ROUTES.RESET)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequireHumanCheck(HUMAN_CHECK_FORMS.PASSWORD_RESET)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.PASSWORD_SUBMIT)
  reset(@Body() body: unknown, @Req() req: Request): Promise<void> {
    return this.passwords.reset(
      withoutTurnstileToken(parseBody(resetPasswordSchema, body)),
      clientMetaOf(this.clientIp, req),
    );
  }

  @Post(PASSWORD_ROUTES.SET)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.PASSWORD_SUBMIT)
  set(@Body() body: unknown, @Req() req: Request): Promise<void> {
    return this.passwords.set(parseBody(setPasswordSchema, body), clientMetaOf(this.clientIp, req));
  }

  @Post(PASSWORD_ROUTES.CHANGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @UseGuards(JwtAuthGuard)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.PASSWORD_CHANGE)
  change(@Req() req: AuthenticatedRequest, @Body() body: unknown): Promise<void> {
    requireAccountActor(req.user.actor);
    return this.passwords.change(
      req.user.accountId,
      parseBody(changePasswordSchema, body),
      clientMetaOf(this.clientIp, req),
    );
  }
}
