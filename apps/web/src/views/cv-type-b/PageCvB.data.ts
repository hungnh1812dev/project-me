import 'server-only';

import type { BffContext } from '@/apis/server/bff/BffRoute.server';
import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { answerOwnerCvRead } from '@/features/cv/Cv.server';
import { sanitizeRichtextOnServer } from '@/libs/SafeRichtext.server';

import { PAGE_CV_B_VISITOR_QUERY, sanitizeCvBRichtext, type PageCvBData } from './PageCvB.graphql';

/** The CV-B data as the owner: sent with their token and never cached; `null` when no published CV-B has the id. */
export async function loadPageCvBForOwner(
  accessToken: string,
  documentId: string,
): Promise<PageCvBData | null> {
  const data = await executeGraphql<Partial<PageCvBData>>(PAGE_CV_B_VISITOR_QUERY, {
    accessToken,
    variables: { documentId },
  });
  if (data.pageCvB === null || data.pageCvB === undefined) return null;
  return sanitizeCvBRichtext(
    { pageCvB: data.pageCvB, cvProfile: data.cvProfile ?? null },
    sanitizeRichtextOnServer,
  );
}

/** `GET /api/v1/cv/b/{documentId}`: the owner's CV-B page data (PS-10 order in `answerOwnerCvRead`). */
export function answerCvBRead(context: BffContext<unknown>): Promise<Response> {
  return answerOwnerCvRead(context, loadPageCvBForOwner);
}
