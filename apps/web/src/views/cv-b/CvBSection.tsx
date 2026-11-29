import type { ReactNode } from 'react';

import { ExternalLink, hasText, Richtext, techNamesOf, type CvCommonText } from '@/features/cv';

import { skillLinesOf, type PageCvB } from './PageCvB.graphql';

/** The text between the parts of a contact, context or role line; no icon or box carries it. */
export const CONTACT_SEPARATOR = ' | ';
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

/** The frame of one CV section: the ruled `h2` when the label loaded, and the content. */
export function CvBSection({
  title,
  children,
}: {
  title: string | null | undefined;
  children: ReactNode;
}) {
  const hasTitle = hasText(title);
  return (
    <section className="mt-8 print:mt-6">
      {hasTitle ? (
        <h2 className="border-cv-rule text-cv-ink break-after-avoid border-b pb-1 text-lg font-semibold">
          {title}
        </h2>
      ) : null}
      <div className={hasTitle ? 'mt-3' : undefined}>{children}</div>
    </section>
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
    <p className="text-cv-text mt-2 text-sm">
      {hasText(label) ? <span className="font-semibold">{label}: </span> : null}
      {names.join(', ')}
    </p>
  );
}

/** "Live link: https://..."; the link text is the full address, never a word. A blank value leaves the line out. */
export function LinkLine({
  label,
  href,
}: {
  label: string | null | undefined;
  href: string | null;
}) {
  if (!hasText(href)) return null;
  return (
    <p className="text-cv-muted mt-1 text-sm wrap-break-word">
      {hasText(label) ? <span className="text-cv-text font-semibold">{label}: </span> : null}
      {isWebAddress(href) ? <ExternalLink href={href}>{href}</ExternalLink> : href}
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
    <CvBSection title={text?.summary}>
      <Richtext html={cv.summary} />
    </CvBSection>
  );
}

export function SkillsSection({ cv, text }: SectionProps) {
  const lines = skillLinesOf(cv.skills);
  if (lines.length === 0) return null;
  return (
    <CvBSection title={text?.skills}>
      <ul className="space-y-1.5">
        {lines.map(({ group, skills }) => (
          <li key={group ?? ''} className={`text-cv-text text-sm ${KEEP_TOGETHER_CLASS}`}>
            {group === null ? null : <span className="font-semibold">{group}: </span>}
            {skills.join(', ')}
          </li>
        ))}
      </ul>
    </CvBSection>
  );
}

export function EducationsSection({ cv, text }: SectionProps) {
  const educations = (cv.educations ?? [])
    .map((education) => ({
      institution: education.institution,
      details: [education.degree, education.period].filter(hasText).join(CONTACT_SEPARATOR),
    }))
    .filter(({ institution, details }) => hasText(institution) || details !== '');
  if (educations.length === 0) return null;
  return (
    <CvBSection title={text?.educations}>
      <ul className="space-y-3">
        {educations.map(({ institution, details }, index) => (
          <li key={index} className={KEEP_TOGETHER_CLASS}>
            {hasText(institution) ? (
              <p className="text-cv-ink text-sm font-semibold">{institution}</p>
            ) : null}
            {details === '' ? null : <p className="text-cv-muted text-sm">{details}</p>}
          </li>
        ))}
      </ul>
    </CvBSection>
  );
}

export function LanguagesSection({ cv, text }: SectionProps) {
  const languages = (cv.languages ?? [])
    .map(({ language, level }) => [language, level].filter(hasText).join(' - '))
    .filter((line) => line !== '');
  if (languages.length === 0) return null;
  return (
    <CvBSection title={text?.languages}>
      <ul className="space-y-1">
        {languages.map((line, index) => (
          <li key={index} className={`text-cv-text text-sm ${KEEP_TOGETHER_CLASS}`}>
            {line}
          </li>
        ))}
      </ul>
    </CvBSection>
  );
}
