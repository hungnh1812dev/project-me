'use client';

import { BFF_ENDPOINTS } from '@/configs/Api.endpoints';
import {
  CvPrintButton,
  CvReadFallback,
  hasText,
  useOwnerCvRead,
  type CvCommonText,
} from '@/features/cv';
import type { NotFoundText } from '@/features/not-found';

import { CvBHeader } from './CvBHeader';
import { EducationsSection, LanguagesSection, SkillsSection, SummarySection } from './CvBSection';
import { FeaturedProjectSection } from './FeaturedProjectSection';
import type { PageCvBData } from './PageCvB.graphql';
import { WorkExperienceSection } from './WorkExperienceSection';

export interface PageCvBClientProps {
  /** The id of the CV-B on this page, the one the BFF read asks for. */
  documentId: string;
  /** The CV labels; `null` leaves every label out. */
  text: CvCommonText | null;
  /** The not-found message; `null` shows the last-resort one. */
  notFoundText: NotFoundText | null;
}

const { CV_B: cvBEndpointOf } = BFF_ENDPOINTS;

const titleOf = ({ pageCvB: { name, headline } }: PageCvBData) =>
  [name, headline].filter(hasText).join(' - ');

export function PageCvBClient({ documentId, text, notFoundText }: PageCvBClientProps) {
  const read = useOwnerCvRead<PageCvBData>({ endpoint: cvBEndpointOf(documentId), titleOf });
  if (read.state !== 'cv') {
    return <CvReadFallback state={read.state} text={text} notFoundText={notFoundText} />;
  }

  const { pageCvB: cv, profile } = read.data;
  return (
    // The toolbar and the print padding are ADR 0028 decision 5's.
    <div className="text-cv-text print:px-cv-page print:py-cv-page-y [print-color-adjust:exact] print:[box-decoration-break:clone]">
      <div className="flex justify-end">
        <CvPrintButton text={text} />
      </div>
      <CvBHeader cv={cv} profile={profile} />
      <SummarySection cv={cv} text={text} />
      <FeaturedProjectSection cv={cv} text={text} />
      <SkillsSection cv={cv} text={text} />
      <WorkExperienceSection cv={cv} text={text} />
      <EducationsSection cv={cv} text={text} />
      <LanguagesSection cv={cv} text={text} />
    </div>
  );
}
