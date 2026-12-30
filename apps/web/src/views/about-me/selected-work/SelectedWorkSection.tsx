import type { ReactNode } from 'react';
import Link from 'next/link';

import { Reveal } from '@/components/motion/Reveal';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { ABOUT_ME_SECTION_ANCHORS, ProjectCover } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { hasText, namesOf } from '@/lib/text/TextTemplate.rules';

import type { PageAboutMeProject, SelectedWorkView } from '../PageAboutMe.graphql';

const TITLE_ID = 'selected-work-title';
const TECHNOLOGY_SEPARATOR = ', ';
const CHALLENGE_CLASS =
  'text-muted-foreground max-w-prose text-base [&_a]:relative [&_a]:z-10 [&_a]:underline [&_p+p]:mt-2';

function SelectedProject({
  project,
  readMore,
}: {
  project: PageAboutMeProject;
  readMore: string | null;
}) {
  const technologies = namesOf(project.techStack).join(TECHNOLOGY_SEPARATOR);
  return (
    <Reveal
      as="article"
      className="group relative grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10"
    >
      <ProjectCover
        cover={project.cover}
        name={project.name}
        className="border-border rounded-surface aspect-[16/10] overflow-hidden border"
      />
      <div className="flex flex-col items-start gap-3.5">
        <h3 className="font-display text-2xl leading-tight font-extrabold tracking-tight text-balance sm:text-3xl">
          <Link
            href={ABOUT_ME_PAGE_PATHS.project(project.documentId)}
            className="focus-visible:ring-ring rounded-item after:absolute after:inset-0 focus-visible:ring-2 focus-visible:outline-none"
          >
            {project.name}
          </Link>
        </h3>
        {hasText(project.summary) ? (
          <p className="text-foreground text-lg">{project.summary}</p>
        ) : null}
        <HTMLParser content={project.challenge} className={CHALLENGE_CLASS} />
        {hasText(project.role) || technologies !== '' ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {hasText(project.role) ? project.role : null}
            {hasText(project.role) && technologies !== '' ? <br /> : null}
            {technologies}
          </p>
        ) : null}
        {readMore !== null ? (
          <span
            aria-hidden="true"
            className="text-primary font-semibold underline underline-offset-4 group-hover:no-underline"
          >
            {readMore}
          </span>
        ) : null}
      </div>
    </Reveal>
  );
}

/** The first two projects as large rows: screenshot, name, summary, challenge, role and technologies (AM-4). */
export function SelectedWorkSection({
  selectedWork,
  children,
}: {
  selectedWork: SelectedWorkView;
  /** The More projects slider, which lives in the same `#projects` section. */
  children?: ReactNode;
}) {
  return (
    <section
      id={ABOUT_ME_SECTION_ANCHORS.PROJECTS}
      {...(selectedWork.title !== null ? { 'aria-labelledby': TITLE_ID } : {})}
      className="flex scroll-mt-20 flex-col gap-10 sm:gap-14"
    >
      {selectedWork.title !== null ? (
        <Reveal
          as="h2"
          id={TITLE_ID}
          className="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl"
        >
          {selectedWork.title}
        </Reveal>
      ) : null}
      {selectedWork.projects.map((project) => (
        <SelectedProject
          key={project.documentId}
          project={project}
          readMore={selectedWork.readMore}
        />
      ))}
      {children}
    </section>
  );
}
