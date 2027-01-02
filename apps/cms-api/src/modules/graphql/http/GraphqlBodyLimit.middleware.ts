import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { ERROR_CODES } from '../../../common/constants/Error.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  closeAfterAnswer,
  createByteCounter,
  declaresBodyOver,
  detachBodyReader,
} from '../../../common/middleware/ByteLimit.rules';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import {
  GRAPHQL_LIMIT_MESSAGES,
  GRAPHQL_LIMITS,
  GRAPHQL_ROUTE,
} from '../application/Graphql.constants';

/** Where `App.setup.ts` mounts the limit: before Nest's JSON parser, so never via `configure(consumer)`. */
export const GRAPHQL_BODY_LIMIT_MOUNT_PATH = `/${API_PREFIX}/${GRAPHQL_ROUTE}`;

/** 413 in the GraphQL error shape (docs/modules/graphql.md "Errors"). */
function tooLarge(req: RequestWithId, res: Response): void {
  if (res.headersSent) return;
  res
    .status(HttpStatus.PAYLOAD_TOO_LARGE)
    .setHeader(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
    .setHeader('Connection', 'close')
    .json({
      errors: [
        {
          message: GRAPHQL_LIMIT_MESSAGES.BODY_TOO_LARGE,
          extensions: {
            code: ERROR_CODES.PAYLOAD_TOO_LARGE,
            ...(req.requestId === undefined ? {} : { requestId: req.requestId }),
          },
        },
      ],
    });
  detachBodyReader(req);
  closeAfterAnswer(req, res);
}

/**
 * Caps the `POST /graphql` body at `MAX_BODY_BYTES` (32 KiB), before the
 * global JSON parser (100 KB) reads it. A declared `Content-Length` over the
 * limit is refused without reading anything; a chunked body is counted as it
 * arrives. Mount it on the GraphQL path before Nest's own parser.
 */
export function graphqlBodyLimit(req: RequestWithId, res: Response, next: NextFunction): void {
  if (req.method !== 'POST') {
    next();
    return;
  }
  if (declaresBodyOver(req, GRAPHQL_LIMITS.MAX_BODY_BYTES)) {
    tooLarge(req, res);
    return;
  }
  const exceedsLimit = createByteCounter(GRAPHQL_LIMITS.MAX_BODY_BYTES);
  req.on('data', (chunk: Buffer) => {
    if (exceedsLimit(chunk)) tooLarge(req, res);
  });
  next();
}
