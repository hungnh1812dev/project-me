'use client';

import { BFF_ENDPOINTS } from '@/config/http/Api.endpoints';
import {
  CvPrintButton,
  CvReadFallback,
  hasText,
  useOwnerCvRead,
  type CvCommonText,
} from '@/features/cv';
import type { NotFoundText } from '@/features/not-found';

import { ContactCard, ProfileAvatar } from './contact/ContactCard';
import type { PageCvData } from './PageCv.graphql';
import { LanguagesSection, SkillsSection, SummarySection } from './sections/CvSection';
import { EducationsSection } from './sections/EducationsSection';
import { ExperiencesSection } from './sections/ExperiencesSection';
import { ProjectsSection } from './sections/ProjectsSection';
import { ReferencesSection } from './sections/ReferencesSection';

export interface PageCvClientProps {
  /** The id of the CV on this page, the one the BFF read asks for. */
  documentId: string;
  /** The CV labels; `null` leaves every label out. */
  text: CvCommonText | null;
  /** The not-found message; `null` shows the last-resort one. */
  notFoundText: NotFoundText | null;
}

const { CV: cvEndpointOf } = BFF_ENDPOINTS;

const titleOf = ({ pageCvA: { name, position } }: PageCvData) =>
  [name, position].filter(hasText).join(' - ');

export function PageCvClient({ documentId, text, notFoundText }: PageCvClientProps) {
  const read = useOwnerCvRead<PageCvData>({ endpoint: cvEndpointOf(documentId), titleOf });
  if (read.state !== 'cv') {
    return <CvReadFallback state={read.state} text={text} notFoundText={notFoundText} />;
  }
  const { data } = read;
  const { pageCvA: cv } = data;

  return (
    // Prints as the on-screen sheet: tints kept, the band edge to edge, the text inside the side margin and the
    // top and bottom spacing repeated on every page (see the @page note in app.css).
    <article className="text-cv-text [print-color-adjust:exact]">
      <header className="bg-cv-band print:px-cv-page relative flex flex-col gap-5 rounded-lg p-6 sm:flex-row sm:items-start print:flex-row print:rounded-none">
        <CvPrintButton text={text} className="absolute top-4 right-4" />
        <ProfileAvatar profile={data.cvProfile} />
        <div className="min-w-0 flex-1 pr-40 sm:pr-48 print:pr-0">
          {cv.name ? (
            <h1 className="text-cv-ink text-3xl font-extrabold tracking-tight uppercase">
              {cv.name}
            </h1>
          ) : null}
          {cv.position ? (
            <p className="text-cv-muted tracking-cv-title mt-1 text-base uppercase">
              {cv.position}
            </p>
          ) : null}
          <ContactCard profile={data.cvProfile} />
        </div>
      </header>
      <div className="print:px-cv-page print:py-cv-page-y print:[box-decoration-break:clone]">
        <SummarySection cv={cv} text={text} />
        <ExperiencesSection cv={cv} text={text} />
        <ProjectsSection cv={cv} text={text} />
        <SkillsSection cv={cv} text={text} />
        <EducationsSection cv={cv} text={text} />
        <LanguagesSection cv={cv} text={text} />
        <ReferencesSection cv={cv} text={text} />
      </div>
    </article>
  );
}
