import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { GraphQLError, visit, type DocumentNode } from 'graphql';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { invalidRequest } from '../../../common/http/RequestParsing.rules';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import { findUnstorableInput } from '../../../common/middleware/StorableText.middleware';
import type { RequestIssue } from '../../../common/validation/SharedSchemas.rules';
import {
  hasUnstorableCharacters,
  UNSTORABLE_TEXT_MESSAGES,
} from '../../../common/validation/StorableText.rules';
import { formatGraphqlError } from './GraphqlError.filter';

/** Body key an issue of the query text is reported under. */
const QUERY_KEY = 'query';

function toGraphqlError(issue: RequestIssue): GraphQLError {
  const originalError = invalidRequest([issue]);
  return new GraphQLError(originalError.message, { originalError });
}

/** The shared check of D28 point 3, answered in the GraphQL error shape. Mount it before the shared one. */
export function refuseUnstorableGraphqlText(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const issue = findUnstorableInput(req);
  if (issue === undefined) {
    next();
    return;
  }
  const error = formatGraphqlError(toGraphqlError(issue), {
    phase: 'validate',
    requestId: req.requestId,
    shouldStripSuggestions: true,
  });
  res
    .status(HttpStatus.BAD_REQUEST)
    .setHeader(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
    .json({ errors: [error] });
}

/**
 * A string in the query text may spell U+0000 as an escape, which passes the check of the
 * body and becomes the character only when GraphQL parses it.
 */
export function findUnstorableLiterals(document: DocumentNode): GraphQLError[] {
  let isFound = false;
  visit(document, {
    StringValue: ({ value }) => {
      isFound ||= hasUnstorableCharacters(value);
    },
  });
  return isFound
    ? [toGraphqlError({ path: [QUERY_KEY], message: UNSTORABLE_TEXT_MESSAGES.VALUE })]
    : [];
}
