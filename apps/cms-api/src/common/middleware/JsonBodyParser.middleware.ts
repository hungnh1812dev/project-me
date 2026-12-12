import { BadRequestException } from '@nestjs/common';
import express, { type NextFunction, type Request, type Response } from 'express';

import { INVALID_JSON_BODY_MESSAGE } from '../http/DescribeHttpException.rules';

const parseJson = express.json();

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
