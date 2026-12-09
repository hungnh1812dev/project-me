import 'server-only';

import type { BffContext } from '@/apis/server/bff/BffRoute.server';
import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import type { CvProfile } from '@/features/cv';
import { answerOwnerCvRead } from '@/features/cv/Cv.server';
import { sanitizeRichtextOnServer } from '@/libs/SafeRichtext.server';

import { PAGE_CV_VISITOR_QUERY, sanitizeCvRichtext, type PageCvData } from './PageCv.graphql';

/** The CV data as the owner: sent with their token and never cached; `null` when no published CV has the id. */
export async function loadPageCvForOwner(
  accessToken: string,
  documentId: string,
): Promise<PageCvData | null> {
  const data = await executeGraphql<Pick<PageCvData, 'pageCvA'> & { cvProfile: CvProfile | null }>(
    PAGE_CV_VISITOR_QUERY,
    { accessToken, variables: { documentId } },
  );
  if (data.pageCvA === null || data.pageCvA === undefined) return null;
  return sanitizeCvRichtext(
    { pageCvA: data.pageCvA, cvProfile: data.cvProfile ?? null },
    sanitizeRichtextOnServer,
  );
}

/** `GET /api/v1/cv/{documentId}`: the owner's CV page data (PS-10 order in `answerOwnerCvRead`). */
export function answerCvRead(context: BffContext<unknown>): Promise<Response> {
  return answerOwnerCvRead(context, loadPageCvForOwner);
}
