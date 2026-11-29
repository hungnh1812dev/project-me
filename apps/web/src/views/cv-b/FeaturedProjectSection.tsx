import { hasText, Richtext, teamSizeText, type CvCommonText } from '@/features/cv';

import {
  CONTACT_SEPARATOR,
  CvBSection,
  KEEP_TOGETHER_CLASS,
  LinkLine,
  TechnologiesLine,
} from './CvBSection';
import type { PageCvB } from './PageCvB.graphql';

export function FeaturedProjectSection({ cv, text }: { cv: PageCvB; text: CvCommonText | null }) {
  const project = cv.featuredProject;
  if (!project) return null;
  const contextLine = [
    project.role,
    project.context,
    project.period,
    teamSizeText(text?.teamSize, project.teamSize),
  ]
    .filter(hasText)
    .join(CONTACT_SEPARATOR);
  const hasContent =
    [project.name, project.summary, project.impact, project.liveLink, project.repositoryLink].some(
      hasText,
    ) || contextLine !== '';
  if (!hasContent) return null;

  return (
    <CvBSection title={text?.featuredProject}>
      <article
        className={`border-cv-panel-edge bg-cv-panel rounded-r-lg border-l-4 p-5 ${KEEP_TOGETHER_CLASS}`}
      >
        {hasText(project.name) ? (
          <h3 className="text-cv-ink break-after-avoid text-lg font-semibold">{project.name}</h3>
        ) : null}
        {contextLine === '' ? null : <p className="text-cv-muted mt-1 text-sm">{contextLine}</p>}
        {hasText(project.summary) ? (
          <p className="text-cv-text mt-2 text-sm">{project.summary}</p>
        ) : null}
        {hasText(project.impact) ? (
          <div className="mt-2">
            <Richtext html={project.impact} />
          </div>
        ) : null}
        <TechnologiesLine label={text?.technologies} value={project.techStack} />
        <LinkLine label={text?.webLink} href={project.liveLink} />
        <LinkLine label={text?.projectLink} href={project.repositoryLink} />
      </article>
    </CvBSection>
  );
}
