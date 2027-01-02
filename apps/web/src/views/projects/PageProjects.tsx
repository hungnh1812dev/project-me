import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { RevealGroup } from '@/components/motion/Reveal';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { ProjectCover } from '@/features/about-me';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf, StructuredData } from '@/features/about-me/StructuredData';
import { isHiddenFromSearch } from '@/features/page-metadata/PageMetadata.graphql';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { hasText, namesOf } from '@/lib/text/TextTemplate.rules';

import {
  PAGE_PROJECTS_QUERY,
  projectsViewOf,
  type PageProjectsData,
  type PageProjectsRow,
  type ProjectsView,
} from './PageProjects.graphql';

/** The list page, or `null` for the not-found page. A failed read throws to the error page (AM-9). One read per render. */
const loadPageProjects = cache(async (): Promise<ProjectsView | null> => {
  const data = await executeGraphql<Partial<PageProjectsData>>(PAGE_PROJECTS_QUERY, {
    mock: 'page-projects',
  });
  return projectsViewOf(data);
});

/** `/about-me/projects` while the list page answers 200 and is not hidden from search, else nothing (AM-11, PS-20). */
export async function livePathsOfProjects(): Promise<string[]> {
  const view = await loadPageProjects();
  return view !== null && !isHiddenFromSearch(view.hideSearchEngine)
    ? [ABOUT_ME_PAGE_PATHS.PROJECTS]
    : [];
}

const TECHNOLOGY_SEPARATOR = ', ';

function ProjectRow({ project }: { project: PageProjectsRow }) {
  const technologies = namesOf(project.techStack).join(TECHNOLOGY_SEPARATOR);
  return (
    <li className="group border-border relative grid grid-cols-[7rem_minmax(0,1fr)] gap-4 border-b py-6 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-8">
      <ProjectCover
        cover={project.cover}
        name={project.name}
        className="border-border rounded-surface aspect-[16/10] self-start overflow-hidden border"
      />
      <div className="flex flex-col items-start gap-2">
        <h2 className="font-display text-xl leading-tight font-extrabold tracking-tight text-balance sm:text-2xl">
          <Link
            href={ABOUT_ME_PAGE_PATHS.project(project.documentId)}
            className="focus-visible:ring-ring rounded-item after:absolute after:inset-0 focus-visible:ring-2 focus-visible:outline-none"
          >
            {project.name}
          </Link>
        </h2>
        {hasText(project.summary) ? <p className="text-foreground">{project.summary}</p> : null}
        {hasText(project.role) || technologies !== '' ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {hasText(project.role) ? project.role : null}
            {hasText(project.role) && technologies !== '' ? <br /> : null}
            {technologies}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Title and description are the page type's `title` and `introduction` (AM-11, AM-19). */
export async function generateMetadata(): Promise<Metadata> {
  const view = await loadPageProjects();
  if (view === null || view.title === null) return {};
  return pageMetadataOf({
    path: ABOUT_ME_PAGE_PATHS.PROJECTS,
    title: view.title,
    description: view.introduction,
    imageAlt: view.title,
    stored: view.metadata,
    hideSearchEngine: view.hideSearchEngine,
  });
}

/** The drawn share picture: the page title (AM-19); 404 while the page is not published. */
export async function shareImageOfPageProjects(): Promise<Response> {
  const view = await loadPageProjects();
  if (view === null || view.title === null) return new Response(null, { status: 404 });
  return shareImageOf({ title: view.title });
}

/** `/about-me/projects` (AM-20): a way back, the title, the lead and every project as one link row. */
export default async function PageProjects() {
  const view = await loadPageProjects();
  if (view === null) notFound();
  return (
    <>
      <StructuredData
        data={await breadcrumbOf([{ name: view.title, path: ABOUT_ME_PAGE_PATHS.PROJECTS }])}
      />
      <div data-wide-page className="flex flex-col gap-8 sm:gap-10">
        <header className="flex flex-col items-start gap-3">
          {view.backLabel !== null ? (
            <Link
              href={ABOUT_ME_PAGE_PATHS.ABOUT_ME}
              className="text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:outline-none"
            >
              <span aria-hidden="true">&larr; </span>
              {view.backLabel}
            </Link>
          ) : null}
          {view.title !== null ? (
            <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">
              {view.title}
            </h1>
          ) : null}
          {view.introduction !== null ? (
            <p className="text-muted-foreground max-w-prose text-lg">{view.introduction}</p>
          ) : null}
        </header>
        <RevealGroup as="ul" className="border-border border-t">
          {view.projects.map((project) => (
            <ProjectRow key={project.documentId} project={project} />
          ))}
        </RevealGroup>
      </div>
    </>
  );
}
