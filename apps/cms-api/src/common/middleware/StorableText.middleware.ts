import type { NextFunction, Request, Response } from 'express';

import { invalidRequest } from '../http/RequestParsing.rules';
import type { RequestIssue } from '../validation/SharedSchemas.rules';
import { findUnstorableText } from '../validation/StorableText.rules';

/** The path as the router will decode it; one it cannot decode is the router's to refuse. */
function decodedPathOf(req: Request): string | undefined {
  try {
    return decodeURIComponent(req.path);
  } catch {
    return undefined;
  }
}

/** The first string of the path, the query or the parsed body that cannot be stored. */
export function findUnstorableInput(req: Request): RequestIssue | undefined {
  return (
    findUnstorableText(decodedPathOf(req)) ??
    findUnstorableText(req.query) ??
    findUnstorableText(req.body)
  );
}

/**
 * D28 point 3: 400 for a request that holds characters the database cannot store. Mount
 * it after the body parsers, so it runs before every guard. A multipart body is not
 * parsed yet here: its reader checks the text fields itself.
 */
export function refuseUnstorableText(req: Request, _res: Response, next: NextFunction): void {
  const issue = findUnstorableInput(req);
  next(issue === undefined ? undefined : invalidRequest([issue]));
}
