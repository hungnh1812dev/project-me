import { isSafeLinkTarget } from '@/utils/SafeLinkTarget.rules';

export interface FooterLink {
  label: string | null;
  url: string | null;
}

export interface ModuleFooterText {
  description: string | null;
  linksTitle: string | null;
  copyright: string | null;
  links: FooterLink[] | null;
}

/** A link the footer and the quick-links menu show. */
export interface ShownFooterLink {
  label: string;
  url: string;
  isMail: boolean;
  isExternal: boolean;
}

/** The site footer text (PS-1 `ModuleFooter`). */
export const MODULE_FOOTER_QUERY = `query ModuleFooter {
  footerText: moduleFooter {
    description
    linksTitle
    copyright
    links {
      label
      url
    }
  }
}`;

/** The engine holds no item limit (PS-3 says at most 8), so the web shows the first 8. */
export const FOOTER_LINKS_MAX = 8;

const MAIL_PREFIX = 'mailto:';
const EXTERNAL_PATTERN = /^https?:\/\//i;
const LAST_BLANK_OR_CONTROL_CODE = 0x20;
const DELETE_CODE = 0x7f;
const BACKSLASH = '\\';

function hasUnsafeMailChar(url: string): boolean {
  return [...url].some((char) => {
    const code = char.charCodeAt(0);
    return code <= LAST_BLANK_OR_CONTROL_CODE || code === DELETE_CODE || char === BACKSLASH;
  });
}

function isMailTarget(url: string): boolean {
  return (
    url.toLowerCase().startsWith(MAIL_PREFIX) &&
    url.length > MAIL_PREFIX.length &&
    !hasUnsafeMailChar(url)
  );
}

function toShownLink(link: FooterLink): ShownFooterLink | null {
  const label = link.label?.trim() ?? '';
  const url = link.url?.trim() ?? '';
  if (label === '' || url === '') return null;
  const isMail = isMailTarget(url);
  if (!isMail && !isSafeLinkTarget(url)) return null;
  return { label, url, isMail, isExternal: EXTERNAL_PATTERN.test(url) };
}

/** The links to show, in stored order: a label, a safe target (D28 point 4), at most `FOOTER_LINKS_MAX`. */
export function shownFooterLinks(text: ModuleFooterText | null): ShownFooterLink[] {
  const shown = (text?.links ?? []).flatMap((link) => toShownLink(link) ?? []);
  return shown.slice(0, FOOTER_LINKS_MAX);
}
