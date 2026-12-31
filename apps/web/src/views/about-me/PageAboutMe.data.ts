import 'server-only';

import { cache } from 'react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { shownProjectsOf } from '@/features/about-me';
import { isHiddenFromSearch } from '@/features/page-metadata/PageMetadata.graphql';
import { shownFooterLinks } from '@/features/site-footer/Footer.graphql';
import { loadFooter } from '@/features/site-footer/Footer.server';
import { hasText } from '@/lib/text/TextTemplate.rules';

import {
  heroOf,
  moreProjectsOf,
  PAGE_ABOUT_ME_QUERY,
  selectedWorkOf,
  skillsOf,
  type HeroView,
  type MoreProjectsView,
  type PageAboutMeData,
  type SelectedWorkView,
  type SkillsView,
} from './PageAboutMe.graphql';
import {
  personalProjectOf,
  type PersonalProjectView,
} from './personal-project/PersonalProjectSection';

/** The sections of `/about-me`; a section with no data is `null` (AM-9). */
export interface PageAboutMeSections {
  hero: HeroView | null;
  selectedWork: SelectedWorkView | null;
  moreProjects: MoreProjectsView | null;
  personalProject: PersonalProjectView | null;
  skills: SkillsView | null;
  /** The page's stored `metadata` and `hideSearchEngine`, read again by the metadata owner (WEB-16). */
  metadata: unknown;
  hideSearchEngine: boolean | null;
}

/** `/about-me` while the page is published and not hidden from search, else nothing (AM-11, PS-20). */
export async function livePathsOfAboutMe(): Promise<string[]> {
  const sections = await loadPageAboutMe();
  return sections !== null && !isHiddenFromSearch(sections.hideSearchEngine)
    ? [ABOUT_ME_PAGE_PATHS.ABOUT_ME]
    : [];
}

/**
 * The page's sections, or `null` while `page-about-me` is not published. A failed read throws, so
 * the error page shows instead of a page with half its sections (AM-9). One read per render.
 */
export const loadPageAboutMe = cache(async (): Promise<PageAboutMeSections | null> => {
  const [data, footer] = await Promise.all([
    executeGraphql<PageAboutMeData>(PAGE_ABOUT_ME_QUERY, { mock: 'page-about-me' }),
    loadFooter(),
  ]);
  const { pageAboutMe } = data;
  if (pageAboutMe === null || pageAboutMe === undefined) return null;
  const projects = shownProjectsOf(data.pageProjectList?.data);
  return {
    hero: heroOf(
      pageAboutMe,
      {
        label: hasText(footer?.linksTitle) ? footer.linksTitle : null,
        links: shownFooterLinks(footer),
      },
      projects.length > 0,
    ),
    selectedWork: selectedWorkOf(pageAboutMe, projects),
    moreProjects: moreProjectsOf(
      pageAboutMe,
      projects,
      data.pageProjectList?.meta?.total,
      data.pageProjects !== null && data.pageProjects !== undefined,
    ),
    personalProject: personalProjectOf(data.pageProjectPersonal),
    skills: skillsOf(pageAboutMe),
    metadata: pageAboutMe.metadata ?? null,
    hideSearchEngine: pageAboutMe.hideSearchEngine ?? null,
  };
});
