import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { Reveal } from '@/components/motion/Reveal';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { documentIdOf, ProjectCover, shownProjectsOf } from '@/features/about-me';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf, StructuredData } from '@/features/about-me/StructuredData';
import { isHiddenFromSearch } from '@/features/page-metadata/PageMetadata.graphql';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { hasText } from '@/lib/text/TextTemplate.rules';

import { hasProjectFacts, ProjectFacts } from './facts/ProjectFacts';
import {
  PAGE_PROJECT_QUERY,
  PROJECT_PAGES_QUERY,
  projectViewOf,
  type PageProjectData,
  type ProjectPagesData,
  type ProjectView,
} from './PageProject.graphql';
import { ProjectStory } from './story/ProjectStory';

/** One project's page, or `null` for the not-found page. A failed read throws to the error page (AM-9). One read per render. */
const loadPageProject = cache(async (documentId: string): Promise<ProjectView | null> => {
  const data = await executeGraphql<Partial<PageProjectData>>(PAGE_PROJECT_QUERY, {
    mock: 'page-project',
    variables: { documentId },
  });
  return projectViewOf(data);
});

/** One address per shown project not hidden from search, in `sortOrder` (AM-11, PS-20); independent of `page-projects`. A failed read rejects. */
export async function livePathsOfProjectPages(): Promise<string[]> {
  const data = await executeGraphql<Partial<ProjectPagesData>>(PROJECT_PAGES_QUERY, {
    mock: 'page-project',
  });
  return shownProjectsOf(data.pageProjectList?.data)
    .filter(({ hideSearchEngine }) => !isHiddenFromSearch(hideSearchEngine))
    .map(({ documentId }) => ABOUT_ME_PAGE_PATHS.project(documentId));
}

type ProjectParams = { params: Promise<{ documentId: string }> };

/** Title is the project's name, description its summary, the share picture its cover (AM-11, AM-19). */
export async function generateMetadata({ params }: ProjectParams): Promise<Metadata> {
  const documentId = documentIdOf((await params).documentId);
  const project = documentId === null ? null : await loadPageProject(documentId);
  if (project === null) return {};
  const cover = project.cover;
  const hasCover = cover !== null && hasText(cover.url);
  return pageMetadataOf({
    path: ABOUT_ME_PAGE_PATHS.project(project.documentId),
    title: project.name,
    description: project.summary ?? project.introduction,
    imageUrl: hasCover ? cover.url : null,
    imageAlt: hasCover && hasText(cover.alt) ? cover.alt : project.name,
    stored: project.metadata,
    hideSearchEngine: project.hideSearchEngine,
  });
}

/** The drawn share picture for a project with no cover: its name and role (AM-19); 404 for an unknown project. */
export async function shareImageOfPageProject({ params }: ProjectParams): Promise<Response> {
  const documentId = documentIdOf((await params).documentId);
  const project = documentId === null ? null : await loadPageProject(documentId);
  if (project === null) return new Response(null, { status: 404 });
  return shareImageOf({
    title: project.name,
    subtitle: project.role,
    footnote: project.technologies.join(TECHNOLOGY_SEPARATOR),
  });
}

const TECHNOLOGY_SEPARATOR = ', ';

const LINK_CLASS =
  'text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:outline-none';

/**
 * `/about-me/projects/<documentId>` (AM-7): the way back, the name, the introduction, the cover, the story,
 * the work and facts, and a link to the next project. A malformed id is a 404 before any read (AM-9).
 */
export default async function PageProject({ params }: { params: Promise<{ documentId: string }> }) {
  const documentId = documentIdOf((await params).documentId);
  if (documentId === null) notFound();
  const project = await loadPageProject(documentId);
  if (project === null) notFound();
  const { labels, next } = project;
  return (
    <>
      <StructuredData
        data={await breadcrumbOf([
          { name: project.listTitle, path: ABOUT_ME_PAGE_PATHS.PROJECTS },
          { name: project.name, path: ABOUT_ME_PAGE_PATHS.project(project.documentId) },
        ])}
      />
      <div data-wide-page className="flex flex-col gap-8 sm:gap-10">
        <header className="flex flex-col items-start gap-3">
          {project.hasListLink && labels.allProjects !== null ? (
            <Link href={ABOUT_ME_PAGE_PATHS.PROJECTS} className={`${LINK_CLASS} text-sm`}>
              <span aria-hidden="true">&larr; </span>
              {labels.allProjects}
            </Link>
          ) : null}
          <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">
            {project.name}
          </h1>
          <HTMLParser
            content={project.introduction}
            className="text-muted-foreground max-w-prose text-lg [&_a]:underline [&_p+p]:mt-3"
          />
        </header>
        <ProjectCover
          cover={project.cover}
          name={project.name}
          className="border-border rounded-surface aspect-[16/10] overflow-hidden border"
        />
        <div
          className={`grid gap-10 lg:gap-14 ${hasProjectFacts(project) ? 'lg:grid-cols-[minmax(0,1fr)_16rem]' : ''}`}
        >
          <div className="flex flex-col gap-8">
            <ProjectStory project={project} />
          </div>
          <ProjectFacts project={project} />
        </div>
        {next !== null ? (
          <Reveal as="nav" className="border-border flex flex-col items-start gap-1 border-t pt-6">
            {labels.nextProject !== null ? (
              <span className="text-muted-foreground text-sm font-semibold">
                {labels.nextProject}
              </span>
            ) : null}
            <Link href={ABOUT_ME_PAGE_PATHS.project(next.documentId)} className={LINK_CLASS}>
              {next.name}
              <span aria-hidden="true"> &rarr;</span>
            </Link>
          </Reveal>
        ) : null}
      </div>
    </>
  );
}
