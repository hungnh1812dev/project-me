import { hasText, Richtext, teamSizeText, type CvCommonText } from '@/features/cv';

import { CvBIcon } from './CvBIcon';
import {
  CV_B_RICHTEXT_CLASS,
  CvBChip,
  CvBSection,
  KEEP_TOGETHER_CLASS,
  LinkLine,
  TechTags,
} from './CvBSection';
import type { PageCvB, PageCvBExperience, PageCvBProject, PageCvBRole } from './PageCvB.graphql';

function ProjectCard({ project, text }: { project: PageCvBProject; text: CvCommonText | null }) {
  const teamSize = teamSizeText(text?.teamSize, project.teamSize);
  const hasHead = [project.name, teamSize].some(hasText);
  return (
    <article className="border-cv-b-line bg-cv-b-fill mt-3 rounded-lg border p-3.5">
      {hasHead ? (
        <div
          className={`flex ${KEEP_TOGETHER_CLASS} break-after-avoid flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {hasText(text?.project) ? (
              <span className="font-cv-b-mono bg-cv-b-primary text-cv-b-on-dark rounded px-1.5 py-0.5 text-xs font-semibold uppercase">
                {text.project}
              </span>
            ) : null}
            {hasText(project.name) ? (
              <h4 className="font-cv-b-display text-cv-b-ink break-after-avoid text-sm font-bold">
                {project.name}
              </h4>
            ) : null}
          </div>
          {hasText(teamSize) ? <CvBChip>{teamSize}</CvBChip> : null}
        </div>
      ) : null}
      {hasText(project.summary) ? (
        <p className="text-cv-b-text mt-2 text-sm leading-relaxed">{project.summary}</p>
      ) : null}
      {hasText(project.contributions) ? (
        <div className="mt-2">
          <Richtext html={project.contributions} className={CV_B_RICHTEXT_CLASS} />
        </div>
      ) : null}
      <div className="border-cv-b-line mt-3 flex flex-col gap-2 border-t pt-3 empty:hidden">
        <TechTags value={project.techStack} />
        <LinkLine icon="liveLink" label={text?.webLink} href={project.liveLink} />
      </div>
    </article>
  );
}

function RoleItem({
  role,
  isLast,
  text,
}: {
  role: PageCvBRole;
  isLast: boolean;
  text: CvCommonText | null;
}) {
  const projects = role.projects ?? [];
  return (
    <article className={`relative pl-5 ${isLast ? '' : 'pb-6'}`}>
      {isLast ? null : (
        <span
          aria-hidden="true"
          className="bg-cv-b-rail absolute top-2.5 bottom-0 left-[5px] w-px"
        />
      )}
      <span
        aria-hidden="true"
        className="border-cv-b-primary bg-cv-b-sheet absolute top-1.5 left-0 size-2.75 rounded-full border-2"
      />
      <div
        className={`flex ${KEEP_TOGETHER_CLASS} break-after-avoid flex-wrap items-baseline justify-between gap-2`}
      >
        {hasText(role.jobTitle) ? (
          <h3 className="font-cv-b-display text-cv-b-ink break-after-avoid text-sm font-bold uppercase">
            {role.jobTitle}
          </h3>
        ) : null}
        {hasText(role.period) ? <CvBChip tone="primary">{role.period}</CvBChip> : null}
      </div>
      {hasText(role.achievements) ? (
        <div className="mt-2">
          <Richtext html={role.achievements} className={CV_B_RICHTEXT_CLASS} />
        </div>
      ) : null}
      {projects.map((project, index) => (
        <ProjectCard key={`${project.name}-${index}`} project={project} text={text} />
      ))}
    </article>
  );
}

function CompanyBlock({
  experience,
  text,
}: {
  experience: PageCvBExperience;
  text: CvCommonText | null;
}) {
  const roles = experience.roles ?? [];
  const hasBar = [experience.company, experience.location].some(hasText);
  return (
    <div className="mt-4 first:mt-0">
      {hasBar ? (
        <div
          className={`bg-cv-b-chip border-cv-b-line mb-3 flex ${KEEP_TOGETHER_CLASS} break-after-avoid flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2`}
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="bg-cv-b-primary size-2 rounded-full" />
            {hasText(experience.company) ? (
              <p className="font-cv-b-display text-cv-b-primary text-base font-bold">
                {experience.company}
              </p>
            ) : null}
          </div>
          {hasText(experience.location) ? (
            <span className="text-cv-b-muted inline-flex items-center gap-1 text-xs">
              <CvBIcon name="address" className="size-3.5" />
              {experience.location}
            </span>
          ) : null}
        </div>
      ) : null}
      {roles.map((role, index) => (
        <RoleItem
          key={`${role.jobTitle}-${index}`}
          role={role}
          isLast={index === roles.length - 1}
          text={text}
        />
      ))}
    </div>
  );
}

export function WorkExperienceSection({ cv, text }: { cv: PageCvB; text: CvCommonText | null }) {
  const experiences = (cv.experiences ?? []).filter(({ roles }) => (roles ?? []).length > 0);
  if (experiences.length === 0) return null;
  return (
    <CvBSection title={text?.experiences} icon="experiences">
      {experiences.map((experience, index) => (
        <CompanyBlock key={`${experience.company}-${index}`} experience={experience} text={text} />
      ))}
    </CvBSection>
  );
}
