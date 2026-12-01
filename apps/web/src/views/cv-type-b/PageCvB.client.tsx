'use client';

import { useState } from 'react';

import { BFF_ENDPOINTS } from '@/configs/Api.endpoints';
import {
  CvReadFallback,
  hasText,
  useOwnerCvRead,
  type CvCommonText,
  type Profile,
} from '@/features/cv';
import type { NotFoundText } from '@/features/not-found';

import { FeaturedProjectSection } from './featured-project/FeaturedProjectSection';
import { Header } from './header/Header';
import type { PageCvBData } from './PageCvB.graphql';
import {
  EducationsSection,
  LanguagesSection,
  SkillsSection,
  SummarySection,
} from './section/Section';
import { Toolbar, ViewOptions } from './toolbar/Toolbar';
import { WorkExperienceSection } from './work-experiences/WorkExperienceSection';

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

/** The toolbar and the sheet; a separate component so the view options start from the loaded CV. */
function CvBDocument({
  cv,
  profile,
  text,
}: {
  cv: PageCvBData['pageCvB'];
  profile: Profile | null;
  text: CvCommonText | null;
}) {
  const [options, setOptions] = useState<ViewOptions>({
    isPhotoShown: cv.showAvatar === true,
    headerStyle: 'light',
    isBlackAndWhite: false,
  });
  return (
    <>
      <Toolbar text={text} profile={profile} options={options} onChange={setOptions} />
      <div
        className={`bg-cv-b-sheet font-cv-b-body text-cv-b-text max-w-cv-b-sheet sm:shadow-cv-b-sheet print:px-cv-page print:py-cv-page-y -mx-4 w-auto [print-color-adjust:exact] sm:mx-auto sm:w-full sm:rounded-xl print:mx-0 print:max-w-none print:rounded-none print:[box-decoration-break:clone] print:shadow-none print:filter-none ${options.isBlackAndWhite ? 'contrast-[1.06] grayscale' : ''}`}
      >
        <Header
          cv={cv}
          profile={profile}
          isPhotoShown={options.isPhotoShown}
          headerStyle={options.headerStyle}
        />
        <div className="px-5 pb-8 sm:px-8 print:px-0 print:pb-0">
          <SummarySection cv={cv} text={text} />
          <FeaturedProjectSection cv={cv} text={text} />
          <SkillsSection cv={cv} text={text} />
          <WorkExperienceSection cv={cv} text={text} />
          <EducationsSection cv={cv} text={text} />
          <LanguagesSection cv={cv} text={text} />
        </div>
      </div>
    </>
  );
}

export function PageCvBClient({ documentId, text, notFoundText }: PageCvBClientProps) {
  const read = useOwnerCvRead<PageCvBData>({ endpoint: cvBEndpointOf(documentId), titleOf });
  if (read.state !== 'cv') {
    return <CvReadFallback state={read.state} text={text} notFoundText={notFoundText} />;
  }
  return <CvBDocument cv={read.data.pageCvB} profile={read.data.profile} text={text} />;
}
