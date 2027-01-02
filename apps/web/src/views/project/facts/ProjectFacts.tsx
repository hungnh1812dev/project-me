import { RevealGroup } from '@/components/motion/Reveal';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { ProjectView } from '../PageProject.graphql';

const TECHNOLOGY_SEPARATOR = ', ';
const FACT_LABEL_CLASS = 'text-muted-foreground text-sm font-semibold';

function Fact({ label, children }: { label: string | null; children: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      {label !== null ? <dt className={FACT_LABEL_CLASS}>{label}</dt> : null}
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}

/** Whether the side column has anything to show; the page leaves its space out otherwise (AM-9). */
export function hasProjectFacts({ work, role, technologies, liveLink }: ProjectView): boolean {
  return work.length > 0 || role !== null || technologies.length > 0 || liveLink !== null;
}

/** The work items, the role, the technologies and the live link; empty parts leave their line out, all empty leaves the column out (AM-7, AM-9). */
export function ProjectFacts({ project }: { project: ProjectView }) {
  const { labels, work, role, technologies, liveLink } = project;
  const hasDetails = role !== null || technologies.length > 0;
  const hasFacts = hasDetails || liveLink !== null;
  if (!hasProjectFacts(project)) return null;
  return (
    <RevealGroup as="aside" className="flex flex-col gap-8">
      {work.length > 0 ? (
        <section className="flex flex-col gap-4">
          {labels.work !== null ? (
            <h2 className="font-display text-xl font-extrabold tracking-tight">{labels.work}</h2>
          ) : null}
          <ul className="flex flex-col gap-4">
            {work.map(({ key, title, description }) => (
              <li key={key} className="flex flex-col gap-1">
                {title !== null ? <h3 className="text-foreground font-semibold">{title}</h3> : null}
                <HTMLParser
                  content={description}
                  className="text-muted-foreground text-sm [&_a]:underline [&_p+p]:mt-2"
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hasFacts ? (
        <div className="flex flex-col gap-4">
          {hasDetails ? (
            <dl className="flex flex-col gap-4">
              {role !== null ? <Fact label={labels.role}>{role}</Fact> : null}
              {technologies.length > 0 ? (
                <Fact label={labels.technologies}>{technologies.join(TECHNOLOGY_SEPARATOR)}</Fact>
              ) : null}
            </dl>
          ) : null}
          {liveLink !== null && labels.openLiveSite !== null ? (
            <div>
              <a
                href={liveLink}
                rel="noopener noreferrer"
                className="text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:outline-none"
              >
                {labels.openLiveSite}
                <span aria-hidden="true"> &rarr;</span>
              </a>
            </div>
          ) : null}
        </div>
      ) : null}
    </RevealGroup>
  );
}
