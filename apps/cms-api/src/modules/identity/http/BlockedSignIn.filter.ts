import { Catch, Injectable, type ArgumentsHost } from '@nestjs/common';

import { ERROR_CODES } from '../../../common/constants/Error.constants';
import { HttpExceptionFilter } from '../../../common/filters/HttpException.filter';
import { describeError } from '../../../common/http/DescribeHttpException.rules';
import { HUMAN_CHECK_ERROR_CODES } from '../../human-check';
import {
  AUDIT_FAILURE_REASONS,
  BlockedSignInsService,
  type SignInBlockReason,
} from '../../security-audit';

const BLOCK_REASONS: Readonly<Record<string, SignInBlockReason>> = {
  [ERROR_CODES.TOO_MANY_REQUESTS]: AUDIT_FAILURE_REASONS.RATE_LIMITED,
  [HUMAN_CHECK_ERROR_CODES.FAILED]: AUDIT_FAILURE_REASONS.HUMAN_CHECK_FAILED,
};

/**
 * SA-22: counts a sign-in request that a guard refused. A guard's refusal
 * reaches no interceptor, only a filter; the answer is the app's usual one.
 */
@Catch()
@Injectable()
export class BlockedSignInFilter extends HttpExceptionFilter {
  constructor(private readonly blocked: BlockedSignInsService) {
    super();
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const reason = BLOCK_REASONS[describeError(exception).errorCode];
    if (reason !== undefined) this.blocked.count(reason);
    super.catch(exception, host);
  }
}
