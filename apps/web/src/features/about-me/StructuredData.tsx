import 'server-only';

import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { pageUrlOf } from '@/features/page-metadata/PageMetadata.server';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { hasText } from '@/lib/text/TextTemplate.rules';

type JsonObject = Readonly<Record<string, unknown>>;

const SCRIPT_UNSAFE = /[<>&\u2028\u2029]/g;

/** JSON that cannot close or open a tag in HTML: every `<`, `>`, `&` and line separator becomes a `\u` escape. */
export function jsonLdTextOf(data: JsonObject): string {
  return JSON.stringify(data).replace(
    SCRIPT_UNSAFE,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * One `application/ld+json` block (AM-19). A data block is not run, so the CSP nonce does not apply.
 * The text goes in as a child (React writes a script child raw), never through `dangerouslySetInnerHTML` (D34).
 */
export function StructuredData({ data }: { data: JsonObject }) {
  return <script type="application/ld+json">{jsonLdTextOf(data)}</script>;
}

/** The profile networks the `Person` links to; the footer holds more links (e-mail, others) that stay out. */
const PROFILE_HOSTS: readonly string[] = ['linkedin.com', 'github.com'];

function isProfileLink(address: string): boolean {
  try {
    const { protocol, hostname } = new URL(address);
    return (
      protocol === 'https:' &&
      PROFILE_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
}

export interface PersonInput {
  name: string | null;
  jobTitle: string | null;
  /** The footer's links; only the LinkedIn and GitHub ones are used. */
  links: readonly { url: string }[];
  /** The skills of the first group. */
  skills: readonly string[];
}

/**
 * `ProfilePage` with its `Person` for `/about-me` (AM-19). It holds the name, job title, profile links
 * and skills only: never an e-mail, phone, address, employer or birth date (flow rule "Must never" 2).
 */
export function profilePageJsonLd(page: { url: string; person: PersonInput }): JsonObject {
  const { name, jobTitle, links, skills } = page.person;
  const profileLinks = links.map((link) => link.url).filter(isProfileLink);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: page.url,
    mainEntity: {
      '@type': 'Person',
      ...(hasText(name) ? { name } : {}),
      ...(hasText(jobTitle) ? { jobTitle } : {}),
      url: page.url,
      ...(profileLinks.length > 0 ? { sameAs: profileLinks } : {}),
      ...(skills.length > 0 ? { knowsAbout: [...skills] } : {}),
    },
  };
}

/** `BreadcrumbList` of the other three pages (AM-19): the trail from `/about-me` to the page. */
export function breadcrumbJsonLd(trail: readonly { name: string; url: string }[]): JsonObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * The `BreadcrumbList` of a page under `/about-me` (AM-19): the site name at `/about-me`, then each
 * named step. A step with no text is left out. Runs in the page render, which is already per request.
 */
export async function breadcrumbOf(
  steps: readonly { name: string | null; path: string }[],
): Promise<ReturnType<typeof breadcrumbJsonLd>> {
  const siteHeader = await loadSiteHeader();
  const root = {
    name: siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName,
    path: ABOUT_ME_PAGE_PATHS.ABOUT_ME,
  };
  const named = steps.flatMap((step) =>
    hasText(step.name) ? [{ name: step.name, path: step.path }] : [],
  );
  return breadcrumbJsonLd(
    [root, ...named].map(({ name, path }) => ({ name, url: pageUrlOf(path) })),
  );
}
