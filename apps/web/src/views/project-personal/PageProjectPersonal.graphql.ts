import { SITE_HOME_LINK_ID } from '@/components/layouts/header/SiteBrand';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { MEDIA_QUERY_FIELDS, safeLinkOf } from '@/features/about-me';
import {
  PAGE_METADATA_SELECTION,
  type PageMetadataRead,
} from '@/features/page-metadata/PageMetadata.graphql';
import { hasText } from '@/lib/text/TextTemplate.rules';

import {
  blockViewOf,
  type SectionBlockContent,
  type SectionBlockView,
} from './blocks/SectionBlock';

/** The personal project page (AM-13): its head and its sections with their blocks, in one read. */
export const PAGE_PROJECT_PERSONAL_QUERY = `query PageProjectPersonal {
  pageProjectPersonal {
    title
    introduction
    repositoryLabel
    repositoryLink
    backLabel
    menuLabel
    ${PAGE_METADATA_SELECTION}
    sections {
      componentUid
      anchor
      menuGroup
      menuTitle
      title
      blocks {
        componentUid
        kind
        body
        image {
          ${MEDIA_QUERY_FIELDS}
        }
        caption
        data
      }
    }
  }
}`;

export interface PageProjectPersonalSectionContent {
  componentUid: string;
  anchor: string | null;
  menuGroup: string | null;
  menuTitle: string | null;
  title: string | null;
  blocks: SectionBlockContent[] | null;
}

export interface PageProjectPersonalPageContent extends PageMetadataRead {
  title: string | null;
  introduction: string | null;
  repositoryLabel: string | null;
  repositoryLink: string | null;
  backLabel: string | null;
  menuLabel: string | null;
  sections: PageProjectPersonalSectionContent[] | null;
}

/** `pageProjectPersonal` is `null` while the type is not published. */
export interface PageProjectPersonalData {
  pageProjectPersonal: PageProjectPersonalPageContent | null;
}

export interface SectionView {
  id: string;
  /** The `id` of the section and the target of its menu entry; `null` when it is not a valid, unique anchor (AM-14). */
  anchor: string | null;
  title: string | null;
  blocks: SectionBlockView[];
}

export interface MenuEntryView {
  anchor: string;
  label: string;
}

export interface MenuGroupView {
  heading: string | null;
  entries: MenuEntryView[];
}

export interface ProjectPersonalView {
  title: string | null;
  introduction: string | null;
  back: { label: string; href: string } | null;
  repositoryLink: { label: string; href: string } | null;
  menuLabel: string | null;
  sections: SectionView[];
  menu: MenuGroupView[];
  /** The page's stored `metadata` and `hideSearchEngine`, read again by the metadata owner (WEB-16). */
  metadata: unknown;
  hideSearchEngine: boolean | null;
}

/** Lower-case letters and digits, single hyphens between them (AM-14). */
const ANCHOR_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Ids the site layout already uses; a section anchor equal to one would repeat the id. */
const RESERVED_ANCHORS: ReadonlySet<string> = new Set([SITE_HOME_LINK_ID]);

/** The anchors that appear once and are valid; every other section has none (AM-14). */
function usableAnchorsOf(
  sections: readonly PageProjectPersonalSectionContent[],
): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const { anchor } of sections) {
    if (hasText(anchor)) counts.set(anchor, (counts.get(anchor) ?? 0) + 1);
  }
  return new Set(
    [...counts]
      .filter(
        ([anchor, count]) =>
          count === 1 && ANCHOR_PATTERN.test(anchor) && !RESERVED_ANCHORS.has(anchor),
      )
      .map(([anchor]) => anchor),
  );
}

/** Entries in stored order; a heading starts where `menuGroup` changes from the entry before. */
function menuOf(
  sections: readonly PageProjectPersonalSectionContent[],
  views: readonly SectionView[],
): MenuGroupView[] {
  const groups: MenuGroupView[] = [];
  sections.forEach((section, index) => {
    const anchor = views[index]?.anchor ?? null;
    const label = hasText(section.menuTitle) ? section.menuTitle : section.title;
    if (anchor === null || !hasText(label)) return;
    const heading = hasText(section.menuGroup) ? section.menuGroup : null;
    const last = groups.at(-1);
    const entry = { anchor, label };
    if (last !== undefined && last.heading === heading) last.entries.push(entry);
    else groups.push({ heading, entries: [entry] });
  });
  return groups;
}

/**
 * The page, or `null` when the type is not published or shows nothing (AM-9). A section with no title
 * and no block is left out; one without a usable anchor shows in the page but not in the menu (AM-14).
 */
export function projectPersonalViewOf(
  content: PageProjectPersonalPageContent | null | undefined,
): ProjectPersonalView | null {
  if (content === null || content === undefined) return null;
  const usable = usableAnchorsOf(content.sections ?? []);
  const sections = (content.sections ?? []).filter(
    (section) => hasText(section.title) || (section.blocks ?? []).length > 0,
  );
  const views: SectionView[] = sections.map((section) => ({
    id: section.componentUid,
    anchor: hasText(section.anchor) && usable.has(section.anchor) ? section.anchor : null,
    title: hasText(section.title) ? section.title : null,
    blocks: (section.blocks ?? []).flatMap((block) => blockViewOf(block, section.title) ?? []),
  }));
  const title = hasText(content.title) ? content.title : null;
  const introduction = hasText(content.introduction) ? content.introduction : null;
  if (title === null && introduction === null && views.length === 0) return null;
  const repositoryAddress = safeLinkOf(content.repositoryLink);
  return {
    title,
    introduction,
    back: hasText(content.backLabel)
      ? { label: content.backLabel, href: ABOUT_ME_PAGE_PATHS.ABOUT_ME }
      : null,
    repositoryLink:
      repositoryAddress !== null && hasText(content.repositoryLabel)
        ? { label: content.repositoryLabel, href: repositoryAddress }
        : null,
    menuLabel: hasText(content.menuLabel) ? content.menuLabel : null,
    sections: views,
    menu: menuOf(sections, views),
    metadata: content.metadata ?? null,
    hideSearchEngine: content.hideSearchEngine ?? null,
  };
}
