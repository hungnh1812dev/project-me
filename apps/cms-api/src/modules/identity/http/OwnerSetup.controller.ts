import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Post,
  Req,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import {
  HUMAN_CHECK_FORMS,
  RequireHumanCheck,
  turnstileTokenSchema,
  withoutTurnstileToken,
} from '../../human-check';
import {
  ownerInputSchema,
  type OwnerBootstrapInput,
} from '../application/owner-setup/OwnerBootstrap.service';
import { OwnerSetupService, SetupClosedError } from '../application/owner-setup/OwnerSetup.service';
import { IDENTITY_RATE_LIMIT_POLICIES, SETUP_ROUTES } from './IdentityHttp.constants';

/** The route body: the shared owner input plus the human-check token (the CLI has none). */
const ownerSetupRequestSchema = ownerInputSchema.extend({
  turnstileToken: turnstileTokenSchema.optional(),
});

/** The setup token is read apart (it is checked before anything else). */
function parseOwnerSetupBody(body: unknown): OwnerBootstrapInput {
  return withoutTurnstileToken(parseRequest(ownerSetupRequestSchema, body));
}

/** The submitted token, if the body carries a non-empty string under it. */
function submittedSetupToken(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  return (body as Record<string, unknown>).setupToken;
}

/** A closed setup answers with the same message Nest gives an unknown route. */
function asUnknownRoute(error: unknown, req: Request): unknown {
  return error instanceof SetupClosedError
    ? new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`)
    : error;
}

/** Answers a setup known to be closed before the human check, whose refusal would show that the route exists (D1). */
@Injectable()
export class OwnerSetupOpenGuard implements CanActivate {
  constructor(private readonly setup: OwnerSetupService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    try {
      await this.setup.refuseWhenKnownClosed(submittedSetupToken(req.body));
    } catch (error) {
      throw asUnknownRoute(error, req);
    }
    return true;
  }
}

/**
 * One-time owner setup (ADR 0005). Public: there is no account yet. Closed
 * (no token configured, or an owner exists), the submit route answers exactly
 * like an unknown route. No cookie and no access token in any answer. The
 * setup token is checked before the rest of the body is read.
 */
@Controller(SETUP_ROUTES.ROOT)
export class OwnerSetupController {
  constructor(private readonly setup: OwnerSetupService) {}

  @Get(SETUP_ROUTES.STATUS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.SETUP_STATUS)
  async status(): Promise<{ open: boolean }> {
    return { open: await this.setup.isOpen() };
  }

  /** Guards run bottom to top: the IP rate limit, the closed state, then the human check (D25). */
  @Post(SETUP_ROUTES.OWNER)
  @HttpCode(HttpStatus.CREATED)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequireHumanCheck(HUMAN_CHECK_FORMS.OWNER_SETUP)
  @UseGuards(OwnerSetupOpenGuard)
  @Throttle(IDENTITY_RATE_LIMIT_POLICIES.SETUP_SUBMIT)
  async createOwner(@Body() body: unknown, @Req() req: Request): Promise<{ email: string }> {
    try {
      await this.setup.admit(submittedSetupToken(body));
      return await this.setup.createOwner(await this.parseAdmitted(body));
    } catch (error) {
      throw asUnknownRoute(error, req);
    }
  }

  private async parseAdmitted(body: unknown): Promise<OwnerBootstrapInput> {
    try {
      return parseOwnerSetupBody(body);
    } catch (error) {
      await this.setup.recordInvalidBody();
      throw error;
    }
  }
}
