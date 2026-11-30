import { hasText, Richtext, teamSizeText, type CvCommonText } from '@/features/cv';

import { CONTACT_SEPARATOR, CvBSection, KEEP_TOGETHER_CLASS, TechnologiesLine } from './CvBSection';
import type { PageCvB, PageCvBProject, PageCvBRole } from './PageCvB.graphql';

const HEADING_CLASS = 'text-cv-ink break-after-avoid text-base font-semibold';

function ProjectItem({ project, text }: { project: PageCvBProject; text: CvCommonText | null }) {
  const teamSize = teamSizeText(text?.teamSize, project.teamSize);
  return (
    <article className={`mt-3 ${KEEP_TOGETHER_CLASS}`}>
      {hasText(project.name) ? <h3 className={HEADING_CLASS}>{project.name}</h3> : null}
      {hasText(project.summary) ? (
        <p className="text-cv-text mt-0.5 text-sm">{project.summary}</p>
      ) : null}
      {hasText(teamSize) ? <p className="text-cv-muted mt-0.5 text-sm">{teamSize}</p> : null}
      {hasText(project.contributions) ? (
        <div className="mt-1">
          <Richtext html={project.contributions} />
        </div>
      ) : null}
      <TechnologiesLine label={text?.technologies} value={project.techStack} />
    </article>
  );
}

function RoleItem({
  role,
  company,
  location,
  text,
}: {
  role: PageCvBRole;
  company: string | null;
  location: string | null;
  text: CvCommonText | null;
}) {
  const roleLine = [role.jobTitle, company, location, role.period]
    .filter(hasText)
    .join(CONTACT_SEPARATOR);
  const projects = role.projects ?? [];
  return (
    <article className={`mt-5 first:mt-0 ${projects.length === 0 ? KEEP_TOGETHER_CLASS : ''}`}>
      {roleLine === '' ? null : <h3 className={HEADING_CLASS}>{roleLine}</h3>}
      {hasText(role.achievements) ? (
        <div className="mt-1.5">
          <Richtext html={role.achievements} />
        </div>
      ) : null}
      {projects.length > 0 ? (
        <div className="mt-3">
          {hasText(text?.projects) ? (
            <p className="text-cv-muted break-after-avoid text-sm font-semibold">
              {text?.projects}
            </p>
          ) : null}
          {projects.map((project, index) => (
            <ProjectItem key={`${project.name}-${index}`} project={project} text={text} />
          ))}
        </div>
      ) : null}
    </article>
  );
}

export function WorkExperienceSection({ cv, text }: { cv: PageCvB; text: CvCommonText | null }) {
  const roles = (cv.experiences ?? []).flatMap(({ company, location, roles: experienceRoles }) =>
    (experienceRoles ?? []).map((role) => ({ role, company, location })),
  );
  if (roles.length === 0) return null;
  return (
    <CvBSection title={text?.experiences} icon="experiences">
      {roles.map(({ role, company, location }, index) => (
        <RoleItem
          key={`${role.jobTitle}-${index}`}
          role={role}
          company={company}
          location={location}
          text={text}
        />
      ))}
    </CvBSection>
  );
}
