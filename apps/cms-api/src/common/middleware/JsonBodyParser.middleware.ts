import { createRequire } from 'node:module';

import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { BODY_LIMITS, NO_STORE_HEADER } from '../constants/Http.constants';
import { describeError, INVALID_JSON_BODY_MESSAGE } from '../http/DescribeHttpException.rules';
import {
  createByteCounter,
  declaresBodyOver,
  detachBodyReader,
  discardBodyAfterAnswer,
} from './ByteLimit.rules';
import type { RequestWithId } from './RequestId.middleware';

/**
 * `express` is not a direct dependency (the pnpm production image would not resolve
 * it); the copy Nest's Express platform runs on is loaded from that package, so the
 * parser is the one Nest would have registered.
 */
const nestExpress = createRequire(require.resolve('@nestjs/platform-express'))('express') as {
  json: (options: { limit: number }) => RequestHandler;
  urlencoded: (options: { limit: number; extended: boolean }) => RequestHandler;
};
const parseJson = nestExpress.json({ limit: BODY_LIMITS.SIGNED_IN_MAX_BYTES });
const parsePublicJson = nestExpress.json({ limit: BODY_LIMITS.PUBLIC_MAX_BYTES });
const parseForm = nestExpress.urlencoded({
  limit: BODY_LIMITS.SIGNED_IN_MAX_BYTES,
  extended: true,
});
const parsePublicForm = nestExpress.urlencoded({
  limit: BODY_LIMITS.PUBLIC_MAX_BYTES,
  extended: true,
});

/** Body types the parsers below read; any other body is left to its own reader (uploads). */
const PARSED_BODY_TYPES = ['json', 'urlencoded'];

/** 413 in the shared error shape while the client may still be sending. */
function answerTooLarge(req: RequestWithId, res: Response): void {
  if (res.headersSent) return;
  const { statusCode, errorCode, message } = describeError(new PayloadTooLargeException());
  detachBodyReader(req);
  discardBodyAfterAnswer(req, res);
  res
    .status(statusCode)
    .setHeader(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
    .json({ statusCode, errorCode, message, requestId: req.requestId });
}

/**
 * The parsers refuse a body over their limit only after reading all of it. This answers
 * at once, from the declared length or while counting the bytes as they arrive, and
 * returns true when it did. The parsers still bound a compressed body once inflated.
 */
function isRefusedAsTooLarge(req: RequestWithId, res: Response, maxBytes: number): boolean {
  if (req.readableEnded || !req.is(PARSED_BODY_TYPES)) return false;
  if (declaresBodyOver(req, maxBytes)) {
    answerTooLarge(req, res);
    return true;
  }
  const exceedsLimit = createByteCounter(maxBytes);
  req.on('data', (chunk: Buffer) => {
    if (exceedsLimit(chunk)) answerTooLarge(req, res);
  });
  return false;
}

/** The parser still gets the chunk that broke the limit and may fail on it: nothing goes on after the answer. */
function unlessAnswered(res: Response, next: NextFunction): NextFunction {
  return (error?: unknown) => {
    if (!res.headersSent) next(error);
  };
}

/** Passes a parse failure on as a fixed message; other errors, such as 413, as they are. */
function withFixedSyntaxError(next: NextFunction): NextFunction {
  return (error?: unknown) =>
    next(error instanceof SyntaxError ? new BadRequestException(INVALID_JSON_BODY_MESSAGE) : error);
}

/**
 * Nest's own JSON parser turns a parse failure into `BadRequestException(<parser
 * message>)`, and that message quotes the start of the body. This stands in for it
 * (the function name `jsonParser` makes Nest skip registering its own) with the
 * limit of D28 and a fixed message.
 */
export function jsonParser(req: Request, res: Response, next: NextFunction): void {
  if (isRefusedAsTooLarge(req, res, BODY_LIMITS.SIGNED_IN_MAX_BYTES)) return;
  parseJson(req, res, unlessAnswered(res, withFixedSyntaxError(next)));
}

/**
 * `jsonParser` with another limit, for routes whose JSON may be larger. Mount it on
 * their paths before the global parsers, which skip a body that is already read.
 */
export function createJsonParser(maxBytes: number): RequestHandler {
  const parse = nestExpress.json({ limit: maxBytes });
  return (req, res, next) => {
    if (!req.is('json')) {
      next();
      return;
    }
    if (isRefusedAsTooLarge(req, res, maxBytes)) return;
    parse(req, res, unlessAnswered(res, withFixedSyntaxError(next)));
  };
}

/** Stands in for Nest's form parser the same way (the name makes Nest skip its own), so its limit is set here too. `jsonParser` runs first and refuses an over-long form body at once. */
export function urlencodedParser(req: Request, res: Response, next: NextFunction): void {
  parseForm(req, res, unlessAnswered(res, next));
}

/**
 * The two parsers with the lower limit of routes that need no session. Mount it on
 * their paths before the global parsers, which skip a body that is already read.
 */
export function publicBodyParser(req: Request, res: Response, next: NextFunction): void {
  if (isRefusedAsTooLarge(req, res, BODY_LIMITS.PUBLIC_MAX_BYTES)) return;
  const goOn = unlessAnswered(res, next);
  parsePublicJson(
    req,
    res,
    withFixedSyntaxError((error?: unknown) => {
      if (error === undefined) parsePublicForm(req, res, goOn);
      else goOn(error);
    }),
  );
}
