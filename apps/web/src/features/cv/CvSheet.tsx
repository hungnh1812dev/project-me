'use client';

import type { ReactNode } from 'react';
import { Button } from '@abyss/form-commons';

import { Richtext as SharedRichtext } from '@/components/Richtext';
import { LAST_RESORT_TEXT } from '@/configs/LastResort.constants';
import {
  LAST_RESORT_NOT_FOUND_TEXT,
  NotFoundMessage,
  type NotFoundText,
} from '@/features/not-found';
import { HTMLParser } from '@/libs/html-parser/HTMLParser';
import { isSafeLinkTarget } from '@/utils/SafeLinkTarget.rules';

import type { CvCommonText, CvProfile } from './Cv.graphql';
import type { OwnerCvRead } from './useOwnerCvRead';

const LINK_CLASS = 'text-cv-ink underline-offset-4 hover:underline print:no-underline';
export const CV_A_RICHTEXT_CLASS =
  'text-sm leading-6 [&_a]:text-cv-ink [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-cv-rule [&_blockquote]:pl-3 [&_li]:mt-0.5 [&_li]:break-inside-avoid [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_pre]:overflow-x-auto [&_strong]:font-semibold [&_strong]:text-cv-text [&_ul]:list-disc [&_ul]:pl-5';
const EMAIL_SHAPE = /^[^\s<>"'@]+@[^\s<>"'@]+$/;
const NOT_DIALABLE = /[^\d+]/g;

export type ContactField = 'email' | 'phone' | 'address' | 'linkedin' | 'github';

/** What a contact value turns into: a link target, or null for plain text. */
const LINK_TARGET_OF: Record<ContactField, (value: string) => string | null> = {
  email: (value) => (EMAIL_SHAPE.test(value) ? `mailto:${value}` : null),
  phone: (value) => {
    const dialable = value.replace(NOT_DIALABLE, '');
    return dialable === '' ? null : `tel:${dialable}`;
  },
  address: () => null,
  linkedin: (value) => (isSafeLinkTarget(value) ? value : null),
  github: (value) => (isSafeLinkTarget(value) ? value : null),
};

/** The link target of a contact value (`mailto:`, `tel:` or a safe address), or null for plain text. */
export function contactLinkTargetOf(field: ContactField, value: string): string | null {
  return LINK_TARGET_OF[field](value);
}

export function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** "Team of 6", or null when the label or the size is missing: a bare number says nothing. */
export function teamSizeText(label: string | null | undefined, size: number | null): string | null {
  return hasText(label) && size !== null ? `${label} ${size}` : null;
}

/** The technology names of a `techStack` JSON value: its non-blank strings, in order. */
export function techNamesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(hasText) : [];
}

/** A link that opens in a new tab; a target that is not safe renders as text. `className` replaces the CV-A look. */
export function ExternalLink({
  href,
  children,
  className = LINK_CLASS,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  if (!isSafeLinkTarget(href)) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

/** Richtext that has already been sanitized on the server. `className` replaces the CV-A look. */
export function Richtext({
  html,
  className = CV_A_RICHTEXT_CLASS,
}: {
  html: string;
  className?: string;
}) {
  return <SharedRichtext html={html} className={className} />;
}

/** True when the profile has a photo whose URL is a safe target. */
export function hasProfilePhoto(avatar: CvProfile['avatar'] | undefined): boolean {
  const url = avatar?.url;
  return Boolean(url) && isSafeLinkTarget(url as string);
}

/** The profile photo when its URL is a safe target, else `fallback` (nothing by default). */
export function ProfilePhoto({
  avatar,
  className,
  fallback = null,
}: {
  avatar: CvProfile['avatar'] | undefined;
  className?: string;
  fallback?: ReactNode;
}) {
  if (!hasProfilePhoto(avatar)) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary origin is allowed by the CSP; next/image would need a loader
    <img src={avatar?.url ?? undefined} alt={avatar?.alt ?? ''} className={className} />
  );
}

/** The print button; nothing when the label is missing or blank. `className` places it, `icon` goes before the label. */
export function CvPrintButton({
  text,
  className,
  variant = 'secondary',
  icon,
}: {
  text: CvCommonText | null;
  className?: string;
  variant?: 'primary' | 'secondary';
  icon?: ReactNode;
}) {
  const label = text?.print?.trim();
  if (!label) return null;
  return (
    <Button
      type="button"
      variant={variant}
      className={className ? `${className} print:hidden` : 'print:hidden'}
      onClick={() => window.print()}
    >
      {icon}
      {label}
    </Button>
  );
}

/** What the page shows while the owner's read has no CV: busy, the not-found message or the no-CV-live text (PS-2). */
export function CvReadFallback({
  state,
  text,
  notFoundText,
}: {
  state: Exclude<OwnerCvRead<unknown>['state'], 'cv'>;
  text: CvCommonText | null;
  notFoundText: NotFoundText | null;
}) {
  if (state === 'loading') return <output aria-busy="true" className="block" />;
  if (state === 'not-found') {
    return <NotFoundMessage text={notFoundText ?? LAST_RESORT_NOT_FOUND_TEXT} />;
  }
  return hasText(text?.noCvText) ? (
    <HTMLParser content={text.noCvText} className={CV_A_RICHTEXT_CLASS} />
  ) : (
    <p>{LAST_RESORT_TEXT.noCvLive}</p>
  );
}
