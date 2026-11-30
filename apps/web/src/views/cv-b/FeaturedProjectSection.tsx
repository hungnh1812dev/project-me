import { hasText, Richtext, teamSizeText, techNamesOf, type CvCommonText } from '@/features/cv';

import {
  CV_B_RICHTEXT_CLASS,
  CvBChip,
  CvBSection,
  FACT_SEPARATOR,
  KEEP_TOGETHER_CLASS,
  LinkLine,
  TechTags,
} from './CvBSection';
import type { PageCvB } from './PageCvB.graphql';

export function FeaturedProjectSection({ cv, text }: { cv: PageCvB; text: CvCommonText | null }) {
  const project = cv.featuredProject;
  if (!project) return null;
  const contextLine = [project.role, project.context].filter(hasText).join(FACT_SEPARATOR);
  const teamSize = teamSizeText(text?.teamSize, project.teamSize);
  const hasContent =
    [
      project.name,
      project.period,
      teamSize,
      project.summary,
      project.impact,
      project.liveLink,
      project.repositoryLink,
    ].some(hasText) ||
    contextLine !== '' ||
    techNamesOf(project.techStack).length > 0;
  if (!hasContent) return null;

  return (
    <CvBSection title={text?.featuredProject} icon="featuredProject" tone="spotlight">
      <article
        className={`border-cv-b-line border-l-cv-b-primary bg-cv-b-fill rounded-lg border border-l-4 p-4 sm:p-5 ${KEEP_TOGETHER_CLASS}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {hasText(project.name) ? (
                <h3 className="font-cv-b-display text-cv-b-ink break-after-avoid text-base font-bold">
                  {project.name}
                </h3>
              ) : null}
              {hasText(text?.spotlight) ? (
                <span className="font-cv-b-mono bg-cv-b-accent-tint border-cv-b-accent-edge text-cv-b-accent-ink rounded-full border px-2 py-0.5 text-xs font-semibold uppercase">
                  {text.spotlight}
                </span>
              ) : null}
            </div>
            {contextLine === '' ? null : (
              <p className="text-cv-b-muted mt-0.5 text-sm">{contextLine}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasText(project.period) ? <CvBChip>{project.period}</CvBChip> : null}
            {hasText(teamSize) ? <CvBChip>{teamSize}</CvBChip> : null}
          </div>
        </div>
        {hasText(project.summary) ? (
          <p className="text-cv-b-text mt-3 text-sm leading-relaxed">{project.summary}</p>
        ) : null}
        {hasText(project.impact) ? (
          <div className="mt-3">
            <Richtext html={project.impact} className={CV_B_RICHTEXT_CLASS} />
          </div>
        ) : null}
        <div className="border-cv-b-line mt-3 flex flex-col gap-2.5 border-t pt-3 empty:hidden">
          <TechTags value={project.techStack} />
          <LinkLine icon="liveLink" label={text?.webLink} href={project.liveLink} />
          <LinkLine icon="repository" label={text?.projectLink} href={project.repositoryLink} />
        </div>
      </article>
    </CvBSection>
  );
}
