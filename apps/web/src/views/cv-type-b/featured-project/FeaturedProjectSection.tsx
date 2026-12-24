import { hasText, techNamesOf, type CvCommonText } from '@/features/cv';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { PageCvB } from '../PageCvB.graphql';
import {
  Chip,
  CV_B_RICHTEXT_CLASS,
  KEEP_TOGETHER_CLASS,
  LinkLine,
  Section,
  teamTextOf,
  TechTags,
} from '../section/Section';

export function FeaturedProjectSection({ cv, text }: { cv: PageCvB; text: CvCommonText | null }) {
  const project = cv.featuredProject;
  if (!project) return null;
  const teamSize = teamTextOf(text, project.teamSize);
  const hasContent =
    [
      project.name,
      project.role,
      project.context,
      project.period,
      teamSize,
      project.summary,
      project.impact,
      project.liveLink,
      project.repositoryLink,
    ].some(hasText) || techNamesOf(project.techStack).length > 0;
  if (!hasContent) return null;

  return (
    <Section title={text?.featuredProject} icon="featuredProject" tone="spotlight">
      <article
        className={`border-cv-b-line border-l-cv-b-primary bg-cv-b-fill rounded-lg border border-l-4 p-4 sm:p-5 ${KEEP_TOGETHER_CLASS}`}
      >
        {/* Print: the title takes a full line and the period sits at the right of the context line, where it always fits. */}
        <div className="flex flex-wrap items-start justify-between gap-2 print:gap-y-1">
          <div className="print:contents">
            <div
              className={`flex flex-wrap items-center gap-2 ${hasText(project.context) ? 'print:w-full' : ''}`}
            >
              {hasText(project.name) ? (
                <h3 className="font-cv-b-display text-cv-b-ink break-after-avoid text-base font-bold print:text-sm">
                  {project.name}
                </h3>
              ) : null}
              {hasText(project.role) ? (
                <span
                  className={`text-cv-b-muted text-sm ${hasText(project.name) ? 'border-cv-b-rail border-l pl-2' : ''}`}
                >
                  {project.role}
                </span>
              ) : null}
              {hasText(text?.spotlight) ? (
                <span className="font-cv-b-mono bg-cv-b-accent-tint border-cv-b-accent-edge text-cv-b-accent-ink rounded-full border px-2 py-0.5 text-xs font-semibold uppercase">
                  {text.spotlight}
                </span>
              ) : null}
            </div>
            {hasText(project.context) ? (
              <p className="text-cv-b-muted mt-0.5 text-sm">{project.context}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 print:ml-auto">
            {hasText(project.period) ? <Chip>{project.period}</Chip> : null}
            {hasText(teamSize) ? <Chip>{teamSize}</Chip> : null}
          </div>
        </div>
        {hasText(project.summary) ? (
          <p className="text-cv-b-text mt-3 text-sm leading-relaxed">{project.summary}</p>
        ) : null}
        {hasText(project.impact) ? (
          <div className="mt-3">
            <HTMLParser content={project.impact} className={CV_B_RICHTEXT_CLASS} />
          </div>
        ) : null}
        <div className="border-cv-b-line mt-3 flex flex-col gap-2.5 border-t pt-3 empty:hidden">
          <TechTags value={project.techStack} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LinkLine icon="repository" label={text?.projectLink} href={project.repositoryLink} />
            {hasText(project.liveLink) ? (
              <div className="sm:ml-auto">
                <LinkLine icon="liveLink" label={text?.webLink} href={project.liveLink} />
              </div>
            ) : null}
          </div>
        </div>
      </article>
    </Section>
  );
}
