import { useId, type ReactNode } from 'react';

import { ExternalLink, hasText, Richtext, techNamesOf, type CvCommonText } from '@/features/cv';

import { CvBIcon, type CvBIconName } from './CvBIcon';
import { skillGroupsOf, type PageCvB } from './PageCvB.graphql';

/** The text between the parts of a contact, context or role line; no icon or box carries it. */
export const CONTACT_SEPARATOR = ' | ';
/** The text between two facts of one line (`role · context`, `language · level`). */
export const FACT_SEPARATOR = ' · ';
const WEB_PROTOCOLS = new Set(['http:', 'https:']);

/** True when the value parses as an `http:` or `https:` address; a relative path, `javascript:` or `data:` value is not one (CCVBC-7). */
export function isWebAddress(value: string): boolean {
  try {
    return WEB_PROTOCOLS.has(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** A block the printer keeps on one page when it fits. */
export const KEEP_TOGETHER_CLASS = 'break-inside-avoid';

const HOVER_COLOUR_CLASS = 'transition-colors duration-150 motion-reduce:transition-none';

/** The look of a section band; one entry per tone, so a new tone is one more line. */
const SECTION_TONES = {
  default: {
    band: 'bg-cv-b-band border-cv-b-line border-l-cv-b-primary',
    badge: 'bg-cv-b-primary',
  },
  spotlight: {
    band: 'bg-cv-b-secondary-tint border-cv-b-secondary-edge border-l-cv-b-secondary',
    badge: 'bg-cv-b-secondary',
  },
} as const;

export type CvBSectionTone = keyof typeof SECTION_TONES;

/** Richtext with a small square marker instead of a disc; the marker is a decoration with no text (PS-9 rule 1). */
export const CV_B_RICHTEXT_CLASS =
  'text-cv-b-text text-sm leading-relaxed [&_li]:relative [&_li]:pl-4 [&_li]:leading-relaxed [&_li]:[orphans:2] [&_li]:[widows:2] [&_ol]:list-decimal [&_ol]:pl-5 [&_ol>li]:pl-1 [&_p+p]:mt-2 [&_strong]:font-semibold [&_strong]:text-cv-b-ink [&_ul]:space-y-1 [&_ul>li]:before:absolute [&_ul>li]:before:top-2.25 [&_ul>li]:before:left-0 [&_ul>li]:before:size-1.25 [&_ul>li]:before:bg-cv-b-primary';

/** The frame of one CV section: a band with its icon badge and `h2` when the label loaded, then the content. */
export function CvBSection({
  title,
  icon,
  tone = 'default',
  children,
}: {
  title: string | null | undefined;
  icon: CvBIconName;
  tone?: CvBSectionTone;
  children: ReactNode;
}) {
  const titleId = useId();
  const hasTitle = hasText(title);
  const look = SECTION_TONES[tone];
  return (
    <section className="mt-6 print:mt-5" aria-labelledby={hasTitle ? titleId : undefined}>
      {hasTitle ? (
        <div
          className={`flex break-after-avoid items-center gap-2.5 rounded-r-lg border border-l-4 px-3 py-2 ${look.band}`}
        >
          <span
            className={`text-cv-b-on-dark flex size-6 shrink-0 items-center justify-center rounded ${look.badge}`}
          >
            <CvBIcon name={icon} className="size-3.5" />
          </span>
          <h2 id={titleId} className="font-cv-b-display text-cv-b-ink text-xs font-bold uppercase">
            {title}
          </h2>
        </div>
      ) : null}
      <div className={hasTitle ? 'mt-3' : undefined}>{children}</div>
    </section>
  );
}

/** A small framed fact (a period, a team size). */
export function CvBChip({ children }: { children: ReactNode }) {
  return (
    <span className="font-cv-b-mono text-cv-b-ink border-cv-b-line bg-cv-b-sheet rounded border px-2 py-0.5 text-xs">
      {children}
    </span>
  );
}

/** The technologies as small tags; nothing when there is no technology. */
export function TechTags({ value }: { value: unknown }) {
  const names = techNamesOf(value);
  if (names.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {names.map((name, index) => (
        <li
          key={`${name}-${index}`}
          className="font-cv-b-mono text-cv-b-muted border-cv-b-line-soft bg-cv-b-chip rounded border px-1.5 py-0.5 text-xs"
        >
          {name}
        </li>
      ))}
    </ul>
  );
}

/** "Technologies: Next.js, Strapi" as one text line; nothing when there is no technology. */
export function TechnologiesLine({
  label,
  value,
}: {
  label: string | null | undefined;
  value: unknown;
}) {
  const names = techNamesOf(value);
  if (names.length === 0) return null;
  return (
    <p className="text-cv-b-text mt-2 text-sm">
      {hasText(label) ? <span className="font-semibold">{label}: </span> : null}
      {names.join(', ')}
    </p>
  );
}

/** An icon, the label and the full address ("Live link: https://..."); a value that is not a web address shows as text. A blank value leaves the line out. */
export function LinkLine({
  icon,
  label,
  href,
}: {
  icon: CvBIconName;
  label: string | null | undefined;
  href: string | null;
}) {
  if (!hasText(href)) return null;
  return (
    <p className="text-cv-b-muted flex items-start gap-1.5 text-sm wrap-break-word">
      <CvBIcon name={icon} className="text-cv-b-secondary mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">
        {hasText(label) ? <span className="text-cv-b-text font-semibold">{label}: </span> : null}
        {isWebAddress(href) ? (
          <ExternalLink
            href={href}
            className={`text-cv-b-secondary hover:text-cv-b-primary underline-offset-2 hover:underline print:no-underline ${HOVER_COLOUR_CLASS}`}
          >
            {href}
          </ExternalLink>
        ) : (
          href
        )}
      </span>
    </p>
  );
}

interface SectionProps {
  cv: PageCvB;
  /** The CV labels; `null` when they could not load, so every title is left out. */
  text: CvCommonText | null;
}

export function SummarySection({ cv, text }: SectionProps) {
  if (!hasText(cv.summary)) return null;
  return (
    <CvBSection title={text?.summary} icon="summary">
      <Richtext html={cv.summary} className={CV_B_RICHTEXT_CLASS} />
    </CvBSection>
  );
}

const PILL_CLASS =
  'text-cv-b-ink border-cv-b-line rounded-md border px-2.5 py-1 text-xs font-medium';

export function SkillsSection({ cv, text }: SectionProps) {
  const groups = skillGroupsOf(cv.skills);
  if (groups.length === 0) return null;
  return (
    <CvBSection title={text?.skills} icon="skills">
      <div className="space-y-4">
        {groups.map(({ group, skills, hasExperience }) => (
          <div key={group ?? ''} className={KEEP_TOGETHER_CLASS}>
            {group === null ? null : (
              <h3 className="font-cv-b-display text-cv-b-ink mb-2 text-xs font-bold uppercase">
                {group}
              </h3>
            )}
            <ul className="flex flex-wrap gap-1.5">
              {skills.map(({ name, experience }, index) => (
                <li
                  key={`${name}-${index}`}
                  className={`${PILL_CLASS} ${hasExperience ? 'bg-cv-b-chip' : 'bg-cv-b-sheet'}`}
                >
                  {hasExperience ? null : (
                    <span
                      aria-hidden="true"
                      className="bg-cv-b-primary mr-1.5 inline-block size-1.5 rounded-full align-middle"
                    />
                  )}
                  {name}
                  {experience === null ? null : (
                    <>
                      {' '}
                      <span className="font-cv-b-mono text-cv-b-muted">({experience})</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </CvBSection>
  );
}

export function EducationsSection({ cv, text }: SectionProps) {
  const educations = (cv.educations ?? []).filter(({ institution, degree, period }) =>
    [institution, degree, period].some(hasText),
  );
  if (educations.length === 0) return null;
  return (
    <CvBSection title={text?.educations} icon="educations">
      <ul className="divide-cv-b-line-soft divide-y">
        {educations.map(({ institution, degree, period }, index) => (
          <li
            key={index}
            className={`flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0 ${KEEP_TOGETHER_CLASS}`}
          >
            <div>
              {hasText(institution) ? (
                <h3 className="font-cv-b-display text-cv-b-ink text-sm font-bold">{institution}</h3>
              ) : null}
              {hasText(degree) ? <p className="text-cv-b-text text-sm">{degree}</p> : null}
            </div>
            {hasText(period) ? <CvBChip>{period}</CvBChip> : null}
          </li>
        ))}
      </ul>
    </CvBSection>
  );
}

export function LanguagesSection({ cv, text }: SectionProps) {
  const languages = (cv.languages ?? [])
    .map(({ language, level }) => [language, level].filter(hasText).join(FACT_SEPARATOR))
    .filter((line) => line !== '');
  if (languages.length === 0) return null;
  return (
    <CvBSection title={text?.languages} icon="languages">
      <ul className="flex flex-wrap gap-1.5">
        {languages.map((line, index) => (
          <li key={index} className={`${PILL_CLASS} bg-cv-b-chip`}>
            {line}
          </li>
        ))}
      </ul>
    </CvBSection>
  );
}
