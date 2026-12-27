import { useId, type ReactNode } from 'react';

import { ExternalLink, hasText, teamSizeText, techNamesOf, type CvCommonText } from '@/features/cv';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import { CvBIcon, CvBIconName } from '../CvBIcon';
import { PageCvB, skillGroupsOf } from '../PageCvB.graphql';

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

export type SectionTone = keyof typeof SECTION_TONES;

/** Rich text with a small square marker instead of a disc; the marker is a decoration with no text (PS-9 rule 1). */
export const CV_B_RICHTEXT_CLASS =
  'text-cv-b-text text-sm leading-relaxed [&_li]:relative [&_li]:pl-4 [&_li]:leading-relaxed [&_li]:[orphans:2] [&_li]:[widows:2] [&_ol]:list-decimal [&_ol]:pl-5 [&_ol>li]:pl-1 [&_p+p]:mt-2 [&_strong]:font-semibold [&_strong]:text-cv-b-ink print:[&_a]:no-underline [&_ul]:space-y-1 [&_ul>li]:before:absolute [&_ul>li]:before:top-2.25 [&_ul>li]:before:left-0 [&_ul>li]:before:size-1.25 [&_ul>li]:before:bg-cv-b-primary print:[&_li]:static print:[&_ul>li]:before:static print:[&_ul>li]:before:mr-2.75 print:[&_ul>li]:before:-ml-4 print:[&_ul>li]:before:float-left print:[&_ul>li]:before:mt-2';

/** The frame of one CV section: a band with its icon badge and `h2` when the label loaded, then the content. */
export function Section({
  title,
  icon,
  tone = 'default',
  children,
}: {
  title: string | null | undefined;
  icon: CvBIconName;
  tone?: SectionTone;
  children: ReactNode;
}) {
  const titleId = useId();
  const hasTitle = hasText(title);
  const look = SECTION_TONES[tone];
  return (
    <section className="mt-6 print:mt-3" aria-labelledby={hasTitle ? titleId : undefined}>
      {hasTitle ? (
        <div
          className={`flex break-after-avoid items-center gap-2.5 rounded-r-lg border border-l-4 px-3 py-2 print:py-1 ${look.band}`}
        >
          <span
            className={`text-cv-b-on-dark flex size-6 shrink-0 items-center justify-center rounded print:hidden ${look.badge}`}
          >
            <CvBIcon name={icon} className="size-3.5" />
          </span>
          <h2
            id={titleId}
            className="font-cv-b-display text-cv-b-ink text-base font-bold uppercase"
          >
            {title}
          </h2>
        </div>
      ) : null}
      <div className={hasTitle ? 'mt-3' : undefined}>{children}</div>
    </section>
  );
}

const CHIP_TONES = {
  default: 'text-cv-b-ink border-cv-b-line bg-cv-b-sheet',
  primary: 'text-cv-b-primary border-cv-b-primary/25 bg-cv-b-primary/10 font-semibold',
} as const;

/** A small framed fact (a period, a team size); the `primary` tone marks a role period. */
export function Chip({
  tone = 'default',
  children,
}: {
  tone?: keyof typeof CHIP_TONES;
  children: ReactNode;
}) {
  return (
    <span className={`font-cv-b-mono rounded border px-2 py-0.5 text-xs ${CHIP_TONES[tone]}`}>
      {children}
    </span>
  );
}

/** The technologies as small tags, printed as one comma-separated line so an ATS can tell them apart; nothing when there is no technology. */
export function TechTags({ value }: { value: unknown }) {
  const names = techNamesOf(value);
  if (names.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5 text-xs print:block">
      {names.map((name, index) => (
        <li
          key={`${name}-${index}`}
          className="font-cv-b-mono text-cv-b-muted border-cv-b-line-soft bg-cv-b-chip rounded border px-1.5 py-0.5 text-xs print:inline print:border-0 print:bg-transparent print:p-0"
        >
          {name}
          {index < names.length - 1 ? <span className="hidden print:inline">, </span> : null}
        </li>
      ))}
    </ul>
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
      <CvBIcon name={icon} className="text-cv-b-secondary mt-0.5 size-4 shrink-0 print:hidden" />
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

/** The team size of a project; a team of one reads as the `soloProject` label. Nothing without a size or its label. */
export function teamTextOf(text: CvCommonText | null, size: number | null): string | null {
  if (!size) return null;
  if (size > 1) return teamSizeText(text?.teamSize, size);
  const solo = text?.soloProject;
  return hasText(solo) ? solo : null;
}

interface SectionProps {
  cv: PageCvB;
  /** The CV labels; `null` when they could not load, so every title is left out. */
  text: CvCommonText | null;
}

export function SummarySection({ cv, text }: SectionProps) {
  if (!hasText(cv.summary)) return null;
  return (
    <Section title={text?.summary} icon="summary">
      <HTMLParser content={cv.summary} className={CV_B_RICHTEXT_CLASS} />
    </Section>
  );
}

const PILL_CLASS = 'text-cv-b-ink border-cv-b-line rounded-md border text-xs font-medium';

export function SkillsSection({ cv, text }: SectionProps) {
  const groups = skillGroupsOf(cv.skills);
  if (groups.length === 0) return null;
  return (
    <Section title={text?.skills} icon="skills">
      <div className="space-y-1">
        {groups.map(({ group, skills }) => (
          <div
            key={group ?? ''}
            className={`flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3 print:flex-row print:gap-3 ${KEEP_TOGETHER_CLASS}`}
          >
            {group === null ? null : (
              <h3 className="font-cv-b-display text-cv-b-ink text-xs leading-relaxed font-bold wrap-break-word after:content-[':'] sm:w-28 sm:shrink-0 print:w-46 print:shrink-0 print:text-[10pt]">
                {group}
              </h3>
            )}
            <ul className="text-cv-b-ink min-w-0 flex-1 text-xs leading-relaxed print:text-[10pt]">
              {skills.map(({ name, experience }, index) => (
                <li key={`${name}-${index}`} className="inline">
                  {name}
                  {experience === null || experience === 0 ? null : (
                    <>
                      {' '}
                      <span className="text-cv-b-muted">
                        ({hasText(text?.years) ? `${experience}${text.years.trim()}` : experience})
                      </span>
                    </>
                  )}
                  {index < skills.length - 1 ? ', ' : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function EducationsSection({ cv, text }: SectionProps) {
  const educations = (cv.educations ?? []).filter(({ institution, degree, period }) =>
    [institution, degree, period].some(hasText),
  );
  if (educations.length === 0) return null;
  return (
    <Section title={text?.educations} icon="educations">
      <ul className="divide-cv-b-line-soft divide-y print:pb-1">
        {educations.map(({ institution, degree, period }, index) => (
          <li
            key={index}
            className={`flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0 ${KEEP_TOGETHER_CLASS}`}
          >
            <div>
              {hasText(institution) ? (
                <h3 className="font-cv-b-display text-cv-b-ink inline text-sm font-bold">
                  {institution}
                </h3>
              ) : null}
              {hasText(degree) ? (
                <p className="text-cv-b-text inline text-sm">
                  {hasText(institution) ? ' | ' : null}
                  {degree}
                </p>
              ) : null}
            </div>
            {hasText(period) ? <Chip>{period}</Chip> : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function LanguagesSection({ cv, text }: SectionProps) {
  const languages = (cv.languages ?? [])
    .map(({ language, level }) =>
      hasText(language) && hasText(level)
        ? `${language} (${level})`
        : [language, level].filter(hasText).join(''),
    )
    .filter((line) => line !== '');
  if (languages.length === 0) return null;
  return (
    <Section title={text?.languages} icon="languages">
      <ul className="flex flex-wrap gap-1.5">
        {languages.map((line, index) => (
          <li key={index} className={`${PILL_CLASS} bg-cv-b-chip px-2.5 py-1`}>
            {line}
          </li>
        ))}
      </ul>
    </Section>
  );
}
