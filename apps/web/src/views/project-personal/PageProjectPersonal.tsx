import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { Reveal } from '@/components/motion/Reveal';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf, StructuredData } from '@/features/about-me/StructuredData';
import { isHiddenFromSearch } from '@/features/page-metadata/PageMetadata.graphql';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import { SectionBlock } from './blocks/SectionBlock';
import {
  PAGE_PROJECT_PERSONAL_QUERY,
  projectPersonalViewOf,
  type PageProjectPersonalData,
  type ProjectPersonalView,
} from './PageProjectPersonal.graphql';
import { SectionMenu } from './section-menu/SectionMenu';

/** The page, or `null` for the not-found page. A failed read throws to the error page (AM-9). One read per render. */
const loadPageProjectPersonal = cache(async (): Promise<ProjectPersonalView | null> => {
  const data = await executeGraphql<Partial<PageProjectPersonalData>>(PAGE_PROJECT_PERSONAL_QUERY, {
    mock: 'page-project-personal',
  });
  return projectPersonalViewOf(data.pageProjectPersonal);
});

/** `/about-me/personal` while the page answers 200 and is not hidden from search, else nothing (AM-11, PS-20). */
export async function livePathsOfProjectPersonal(): Promise<string[]> {
  const view = await loadPageProjectPersonal();
  return view !== null && !isHiddenFromSearch(view.hideSearchEngine)
    ? [ABOUT_ME_PAGE_PATHS.PERSONAL]
    : [];
}

/** Title and description are the page type's `title` and `introduction` (AM-11, AM-19). */
export async function generateMetadata(): Promise<Metadata> {
  const view = await loadPageProjectPersonal();
  if (view === null || view.title === null) return {};
  return pageMetadataOf({
    path: ABOUT_ME_PAGE_PATHS.PERSONAL,
    title: view.title,
    description: view.introduction,
    imageAlt: view.title,
    stored: view.metadata,
    hideSearchEngine: view.hideSearchEngine,
  });
}

/** The drawn share picture: the page title (AM-19); 404 while the page is not published. */
export async function shareImageOfPageProjectPersonal(): Promise<Response> {
  const view = await loadPageProjectPersonal();
  if (view === null || view.title === null) return new Response(null, { status: 404 });
  return shareImageOf({ title: view.title });
}

/** North-east arrow: JSX has no named entity for it. */
const NEW_TAB_ARROW = '\u2197';
const LINK_CLASS =
  'text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:outline-none';

/**
 * `/about-me/personal` (AM-13 to AM-15): the way back, the title, the lead, the repository link, then the
 * section menu beside the sections in their stored order. A section with no valid anchor shows without a menu entry.
 */
export default async function PageProjectPersonal() {
  const view = await loadPageProjectPersonal();
  if (view === null) notFound();
  const { back, repositoryLink } = view;
  return (
    <>
      <StructuredData
        data={await breadcrumbOf([{ name: view.title, path: ABOUT_ME_PAGE_PATHS.PERSONAL }])}
      />
      <div data-wide-page className="flex flex-col gap-8 sm:gap-10">
        <header className="flex flex-col items-start gap-3">
          {back !== null ? (
            <Link href={back.href} className={`${LINK_CLASS} text-sm`}>
              <span aria-hidden="true">&larr; </span>
              {back.label}
            </Link>
          ) : null}
          {view.title !== null ? (
            <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">
              {view.title}
            </h1>
          ) : null}
          <HTMLParser
            content={view.introduction}
            className="text-muted-foreground max-w-prose text-lg [&_a]:underline [&_p+p]:mt-3"
          />
          {repositoryLink !== null ? (
            <a
              href={repositoryLink.href}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_CLASS}
            >
              {repositoryLink.label}
              <span aria-hidden="true">{NEW_TAB_ARROW}</span>
            </a>
          ) : null}
        </header>
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
          <SectionMenu label={view.menuLabel} groups={view.menu} />
          <div className="flex min-w-0 flex-col gap-12">
            {view.sections.map((section) => (
              <Reveal
                as="section"
                key={section.id}
                id={section.anchor ?? undefined}
                aria-labelledby={section.title !== null ? `${section.id}-title` : undefined}
                tabIndex={section.anchor !== null ? -1 : undefined}
                className="scroll-mt-32 focus:outline-none lg:scroll-mt-24"
              >
                {section.title !== null ? (
                  <h2
                    id={`${section.id}-title`}
                    className="font-display mb-4 text-2xl leading-tight font-extrabold tracking-tight text-balance"
                  >
                    {section.title}
                  </h2>
                ) : null}
                <div className="flex flex-col gap-6">
                  {section.blocks.map((block) => (
                    <SectionBlock key={block.id} block={block} />
                  ))}
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
