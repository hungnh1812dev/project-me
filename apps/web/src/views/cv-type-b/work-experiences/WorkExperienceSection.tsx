import { hasText, type CvCommonText } from '@/features/cv';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import { CvBIcon } from '../CvBIcon';
import type { PageCvB, PageCvBExperience, PageCvBProject, PageCvBRole } from '../PageCvB.graphql';
import {
  Chip,
  CV_B_RICHTEXT_CLASS,
  KEEP_TOGETHER_CLASS,
  LinkLine,
  Section,
  teamTextOf,
  TechTags,
} from '../section/Section';

function ProjectCard({ project, text }: { project: PageCvBProject; text: CvCommonText | null }) {
  const teamSize = teamTextOf(text, project.teamSize);
  const hasHead = [project.name, teamSize, project.liveLink].some(hasText);
  return (
    <article className="border-cv-b-line bg-cv-b-fill mt-3 rounded-lg border p-3.5 print:border-0 print:bg-transparent print:p-0">
      {hasHead ? (
        <div
          className={`flex ${KEEP_TOGETHER_CLASS} break-after-avoid flex-wrap items-center justify-between gap-x-4 gap-y-1`}
        >
          <div className="flex flex-wrap items-center gap-x-2">
            {hasText(project.name) ? (
              <h4 className="font-cv-b-display text-cv-b-ink break-after-avoid text-sm font-bold">
                {project.name}
              </h4>
            ) : null}
            {hasText(teamSize) ? (
              <span
                className={`text-cv-b-muted text-xs ${hasText(project.name) ? 'border-cv-b-rail border-l pl-2' : ''}`}
              >
                {teamSize}
              </span>
            ) : null}
          </div>
          <LinkLine icon="liveLink" label={text?.webLink} href={project.liveLink} />
        </div>
      ) : null}
      {hasText(project.summary) ? (
        <p className="text-cv-b-text mt-2 text-sm leading-relaxed">{project.summary}</p>
      ) : null}
      {hasText(project.contributions) ? (
        <div className="mt-2">
          <HTMLParser content={project.contributions} className={CV_B_RICHTEXT_CLASS} />
        </div>
      ) : null}
      <div className="border-cv-b-line mt-3 flex break-before-avoid break-inside-avoid flex-col gap-2 border-t pt-3 empty:hidden">
        <TechTags value={project.techStack} />
      </div>
    </article>
  );
}

/** The rail is a background, not the border, so it can start and end at a marker (8px down, under the square) and still split with its role at a page break. */
const RAIL_CLASS =
  'bg-[linear-gradient(var(--color-cv-b-rail),var(--color-cv-b-rail))] bg-origin-border bg-no-repeat';

/** From the first marker of a company to its last one; a single role has no rail. */
function railOf(isFirst: boolean, isLast: boolean): string {
  if (isFirst && isLast) return '';
  if (isFirst) return `${RAIL_CLASS} bg-size-[1px_100%] bg-position-[0_8px]`;
  if (isLast) return `${RAIL_CLASS} bg-size-[1px_8px] bg-position-[0_0]`;
  return `${RAIL_CLASS} bg-size-[1px_100%] bg-position-[0_0]`;
}

function RoleItem({
  role,
  isFirst,
  isLast,
  text,
}: {
  role: PageCvBRole;
  isFirst: boolean;
  isLast: boolean;
  text: CvCommonText | null;
}) {
  const projects = role.projects ?? [];
  return (
    <article
      className={`ml-[5px] border-l border-transparent pl-3.5 ${isLast ? '' : 'pb-6'} ${railOf(isFirst, isLast)}`}
    >
      <div className={`${KEEP_TOGETHER_CLASS} break-after-avoid`}>
        {/* Placed by a float: Chrome prints positioned or transformed boxes last, which reorders the text an ATS reads. */}
        <span
          aria-hidden="true"
          className="bg-cv-b-primary float-left mt-1.5 -ml-[19px] size-[9px] print:mt-2 print:-ml-[14.5px] print:size-[7px]"
        />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {hasText(role.jobTitle) ? (
            <h3 className="font-cv-b-display text-cv-b-ink break-after-avoid text-sm font-bold uppercase">
              {role.jobTitle}
            </h3>
          ) : null}
          {hasText(role.period) ? <Chip>{role.period}</Chip> : null}
        </div>
      </div>
      {hasText(role.achievements) ? (
        <div className="mt-2">
          <HTMLParser content={role.achievements} className={CV_B_RICHTEXT_CLASS} />
        </div>
      ) : null}
      {projects.length > 0 && hasText(text?.project) ? (
        <p className="font-cv-b-display text-cv-b-primary after:border-cv-b-primary mt-3 flex break-after-avoid items-center gap-2 text-sm font-bold uppercase after:flex-1 after:border-t">
          {text.project}
        </p>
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
            <span aria-hidden="true" className="bg-cv-b-primary size-2 rounded-full print:hidden" />
            {hasText(experience.company) ? (
              <p className="font-cv-b-display text-cv-b-primary text-base font-bold print:text-[15px]">
                {experience.company}
              </p>
            ) : null}
          </div>
          {hasText(experience.location) ? (
            <span className="text-cv-b-muted inline-flex items-center gap-1 text-xs">
              <CvBIcon name="address" className="size-3.5 print:hidden" />
              {experience.location}
            </span>
          ) : null}
        </div>
      ) : null}
      {roles.map((role, index) => (
        <RoleItem
          key={`${role.jobTitle}-${index}`}
          role={role}
          isFirst={index === 0}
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
    <Section title={text?.experiences} icon="experiences">
      {experiences.map((experience, index) => (
        <CompanyBlock key={`${experience.company}-${index}`} experience={experience} text={text} />
      ))}
    </Section>
  );
}
