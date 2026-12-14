import { createRequire } from 'node:module';

import { BadRequestException } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { INVALID_JSON_BODY_MESSAGE } from '../http/DescribeHttpException.rules';

/**
 * `express` is not a direct dependency (the pnpm production image would not resolve
 * it); the copy Nest's Express platform runs on is loaded from that package, so the
 * parser is the one Nest would have registered.
 */
const nestExpress = createRequire(require.resolve('@nestjs/platform-express'))('express') as {
  json: () => RequestHandler;
};
const parseJson = nestExpress.json();

/**
 * Nest's own JSON parser turns a parse failure into `BadRequestException(<parser
 * message>)`, and that message quotes the start of the body. This stands in for it
 * (same defaults; the function name `jsonParser` makes Nest skip registering its
 * own) and answers with a fixed message. Other errors, such as 413, pass through.
 */
export function jsonParser(req: Request, res: Response, next: NextFunction): void {
  parseJson(req, res, (error?: unknown) => {
    if (error instanceof SyntaxError) {
      next(new BadRequestException(INVALID_JSON_BODY_MESSAGE));
      return;
    }
    next(error);
  });
}
