'use client';

import { useState } from 'react';

import { BFF_ENDPOINTS } from '@/config/http/Api.endpoints';
import {
  CvReadFallback,
  hasText,
  useOwnerCvRead,
  type CvCommonText,
  type CvProfile,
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

const titleOf = ({ pageCvB: { name, position: headline } }: PageCvBData) =>
  [name, headline].filter(hasText).join(' - ');

/** The toolbar and the sheet; a separate component so the view options start from the loaded CV. */
function CvBDocument({
  cv,
  profile,
  text,
}: {
  cv: PageCvBData['pageCvB'];
  profile: CvProfile | null;
  text: CvCommonText | null;
}) {
  const [options, setOptions] = useState<ViewOptions>({
    isPhotoShown: true,
    headerStyle: 'dark',
    isBlackAndWhite: false,
    isFeaturedProjectFirst: false,
  });
  const experience = <WorkExperienceSection key="experience" cv={cv} text={text} />;
  const featuredProject = <FeaturedProjectSection key="featuredProject" cv={cv} text={text} />;
  return (
    <>
      <Toolbar
        text={text}
        profile={profile}
        hasFeaturedProject={cv.featuredProject !== null}
        options={options}
        onChange={setOptions}
      />
      <div
        className={`bg-cv-b-sheet font-cv-b-body text-cv-b-text max-w-cv-b-sheet sm:shadow-cv-b-sheet -mx-4 w-auto [print-color-adjust:exact] sm:mx-auto sm:w-full sm:rounded-xl print:mx-0 print:max-w-none print:rounded-none print:shadow-none print:filter-none print:[--font-face-body:var(--font-face-print)] print:[--font-face-display:var(--font-face-print)] print:[--font-face-mono:var(--font-face-print)] print:[--leading-relaxed:1.35] print:[--spacing:0.1875rem] ${options.isBlackAndWhite ? 'contrast-[1.06] grayscale' : ''}`}
      >
        <Header
          cv={cv}
          profile={profile}
          text={text}
          isPhotoShown={options.isPhotoShown}
          headerStyle={options.headerStyle}
        />
        {/* Print: a real table, because Chrome repeats only a real thead and tfoot on every page (layout only, so role presentation and aria-hidden spacers); they keep a top and bottom gap on each page while the content still breaks mid-block. The negative top margin cancels the thead gap on page 1, under the header. */}
        <table role="presentation" className="print:-mt-cv-b-page-y w-full">
          <thead className="hidden print:table-header-group">
            <tr>
              <td aria-hidden="true" className="h-cv-b-page-y p-0" />
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-0 align-top">
                <div className="print:px-cv-page px-5 pb-8 sm:px-8 print:pt-3 print:pb-0">
                  <SummarySection cv={cv} text={text} />
                  <SkillsSection cv={cv} text={text} />
                  {/* Moved in the document, not by CSS: the PDF text order must follow it. */}
                  {options.isFeaturedProjectFirst
                    ? [featuredProject, experience]
                    : [experience, featuredProject]}
                  <EducationsSection cv={cv} text={text} />
                  <LanguagesSection cv={cv} text={text} />
                </div>
              </td>
            </tr>
          </tbody>
          <tfoot className="hidden print:table-footer-group">
            <tr>
              <td aria-hidden="true" className="h-cv-b-page-y p-0" />
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export function PageCvBClient({ documentId, text, notFoundText }: PageCvBClientProps) {
  const read = useOwnerCvRead<PageCvBData>({ endpoint: cvBEndpointOf(documentId), titleOf });
  if (read.state !== 'cv') {
    return <CvReadFallback state={read.state} text={text} notFoundText={notFoundText} />;
  }
  return <CvBDocument cv={read.data.pageCvB} profile={read.data.cvProfile} text={text} />;
}
