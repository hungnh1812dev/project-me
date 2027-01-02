import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { ERROR_CODES } from '../../../common/constants/Error.constants';
import {
  closeAfterAnswer,
  createByteCounter,
  declaresBodyOver,
} from '../../../common/middleware/ByteLimit.rules';
import { createJsonParser } from '../../../common/middleware/JsonBodyParser.middleware';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import { BULK_LIMITS, BULK_MESSAGES, DOCUMENT_WRITE_LIMITS } from '../domain/Documents.constants';
import { DOCUMENTS_ROUTES } from './DocumentsHttp.constants';

/** Where `App.setup.ts` mounts the limit: before Nest's JSON parser, so never via `configure(consumer)`. */
export const BULK_BODY_LIMIT_MOUNT_PATHS = [
  `/${API_PREFIX}/${DOCUMENTS_ROUTES.COLLECTION_ROOT}/${DOCUMENTS_ROUTES.BULK_PREFIX}`,
];

/** Routes of one document, whose write may carry a `richtext` at its cap; mounted after the bulk limit, which reads its own bodies. */
export const DOCUMENT_BODY_LIMIT_MOUNT_PATHS = [
  `/${API_PREFIX}/${DOCUMENTS_ROUTES.COLLECTION_ROOT}`,
  `/${API_PREFIX}/${DOCUMENTS_ROUTES.SINGLE_ROOT}`,
];

export const documentBodyParser: RequestHandler = createJsonParser(
  DOCUMENT_WRITE_LIMITS.MAX_BODY_BYTES,
);

function reject(
  req: RequestWithId,
  res: Response,
  status: HttpStatus,
  errorCode: string,
  message: string,
): void {
  if (res.headersSent) return;
  res.status(status).setHeader('Connection', 'close').json({
    statusCode: status,
    errorCode,
    message,
    requestId: req.requestId,
  });
  closeAfterAnswer(req, res);
}

/**
 * Reads the JSON body of `POST /documents/collection/:slug/bulk/*` up to
 * `BULK_LIMITS.MAX_BODY_BYTES` (1 MB, SPEC §6), ahead of Nest's global parser
 * (100 KB) and the document write parser. Once the stream is consumed that parser skips the request. A
 * declared `Content-Length` over the limit is refused without reading; a
 * chunked body is counted as it arrives. Mount it on the bulk prefix.
 */
export function bulkBodyLimit(req: Request, res: Response, next: NextFunction): void {
  const request = req as RequestWithId & Request;
  if (req.method !== 'POST' || !req.is('json')) {
    next();
    return;
  }
  const tooLarge = (): void =>
    reject(
      request,
      res,
      HttpStatus.PAYLOAD_TOO_LARGE,
      ERROR_CODES.PAYLOAD_TOO_LARGE,
      BULK_MESSAGES.BODY_TOO_LARGE,
    );
  if (declaresBodyOver(req, BULK_LIMITS.MAX_BODY_BYTES)) {
    tooLarge();
    return;
  }
  const chunks: Buffer[] = [];
  const exceedsLimit = createByteCounter(BULK_LIMITS.MAX_BODY_BYTES);
  let aborted = false;
  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    if (exceedsLimit(chunk)) {
      aborted = true;
      chunks.length = 0;
      tooLarge();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (aborted) return;
    try {
      req.body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } catch {
      reject(
        request,
        res,
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.BAD_REQUEST,
        BULK_MESSAGES.INVALID_JSON,
      );
      return;
    }
    next();
  });
  req.on('error', () => {
    if (!aborted) next();
  });
}
