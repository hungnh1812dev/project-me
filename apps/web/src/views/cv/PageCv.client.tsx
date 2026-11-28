'use client';

import { useQuery } from '@tanstack/react-query';

import { clientApi } from '@/apis/client/Api.client';
import { BFF_ENDPOINTS } from '@/configs/Api.endpoints';
import { CvPrintButton, type CvCommonText } from '@/features/cv';
import { useWebSession, type WebSession } from '@/features/session';

import { ContactCard, ProfileAvatar } from './ContactCard';
import { LanguagesSection, SkillsSection, SummarySection } from './CvSection';
import { EducationsSection } from './EducationsSection';
import { ExperiencesSection } from './ExperiencesSection';
import type { PageCvData } from './PageCv.graphql';
import { ProjectsSection } from './ProjectsSection';
import { ReferencesSection } from './ReferencesSection';

/** Who the data belongs to, so one account's cache entry is never read by another. */
function actorKeyOf({ status, user }: WebSession): string {
  return status === 'authenticated' && user !== null ? `account:${user.id}` : 'no-account';
}

/** The owner's CV through the BFF, sanitized by the server; dropped from memory as soon as nothing shows it. */
function usePageCvData(documentId: string) {
  const actor = actorKeyOf(useWebSession());
  return useQuery({
    queryKey: ['cv', documentId, actor],
    queryFn: async () => {
      const { data } = await clientApi.get<PageCvData>(BFF_ENDPOINTS.CV(documentId));
      return data;
    },
    retry: false,
    gcTime: 0,
  });
}

export interface PageCvClientProps {
  /** The id of the CV on this page, the one the BFF read asks for. */
  documentId: string;
  /** The CV labels; `null` leaves every label out. */
  text: CvCommonText | null;
}

export function PageCvClient({ documentId, text }: PageCvClientProps) {
  const { data, isPending, isError } = usePageCvData(documentId);

  if (isPending) {
    return <output aria-busy="true" className="block" />;
  }
  // The not-found and no-CV-live states of a failed read come with CVB-9.
  if (isError) return null;
  const { pageCvA: cv } = data;

  return (
    // Prints as the on-screen sheet: tints kept, the band edge to edge, the text inside the side margin and the
    // top and bottom spacing repeated on every page (see the @page note in app.css).
    <article className="text-cv-text [print-color-adjust:exact]">
      <header className="bg-cv-band print:px-cv-page relative flex flex-col gap-5 rounded-lg p-6 sm:flex-row sm:items-start print:flex-row print:rounded-none">
        <CvPrintButton text={text} className="absolute top-4 right-4" />
        <ProfileAvatar profile={data.profile} />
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
          <ContactCard profile={data.profile} />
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
