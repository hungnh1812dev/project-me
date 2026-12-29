import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import {
  ABOUT_ME_SECTION_ANCHORS,
  MEDIA_QUERY_FIELDS,
  safeLinkOf,
  type AboutMeMedia,
  type AboutMeProject,
} from '@/features/about-me';
import type { ShownFooterLink } from '@/features/site-footer/Footer.graphql';
import { hasText, namesOf } from '@/lib/text/TextTemplate.rules';

/** The projects the page reads: the two of Selected work and the ten of More projects (AM-4). */
export const PAGE_ABOUT_ME_PROJECTS_MAX = 12;

/** The `/about-me` content (AM-2): the page type and its first projects in their place, in one read. */
export const PAGE_ABOUT_ME_QUERY = `query PageAboutMe {
  pageAboutMe {
    hero {
      componentUid
      name
      headline
      introduction
      portrait {
        ${MEDIA_QUERY_FIELDS}
      }
      projectsButton
    }
    projectsTitle
    moreProjectsTitle
    readMore
    allProjectsButton
    skillsTitle
    skillGroups {
      componentUid
      name
      description
      skills
    }
    labels {
      previousCard
      nextCard
    }
  }
  pageProjects {
    title
  }
  pageProjectPersonal {
    cardTitle
    cardDescription
    pageButton
    repositoryLabel
    repositoryLink
    steps {
      componentUid
      title
      description
      image {
        ${MEDIA_QUERY_FIELDS}
      }
    }
    highlights {
      componentUid
      title
      description
    }
  }
  pageProjectList(pageSize: ${PAGE_ABOUT_ME_PROJECTS_MAX}, sort: [{ field: sortOrder, direction: ASC }]) {
    data {
      documentId
      name
      sortOrder
      summary
      role
      cover {
        ${MEDIA_QUERY_FIELDS}
      }
      techStack
      challenge
    }
    meta {
      total
    }
  }
}`;

export type PageAboutMeProject = Pick<
  AboutMeProject,
  'documentId' | 'name' | 'sortOrder' | 'summary' | 'role' | 'cover' | 'techStack' | 'challenge'
>;

export interface PageAboutMeSkillGroup {
  componentUid: string;
  name: string | null;
  description: string | null;
  skills: unknown;
}

export interface PageAboutMeContent {
  hero: {
    name: string | null;
    headline: string | null;
    introduction: string | null;
    portrait: AboutMeMedia | null;
    projectsButton: string | null;
  } | null;
  projectsTitle: string | null;
  moreProjectsTitle: string | null;
  readMore: string | null;
  allProjectsButton: string | null;
  skillsTitle: string | null;
  skillGroups: PageAboutMeSkillGroup[] | null;
  labels: { previousCard: string | null; nextCard: string | null } | null;
}

export interface PageProjectPersonalContent {
  cardTitle: string | null;
  cardDescription: string | null;
  pageButton: string | null;
  repositoryLabel: string | null;
  repositoryLink: string | null;
  steps:
    | {
        componentUid: string;
        title: string | null;
        description: string | null;
        image: AboutMeMedia | null;
      }[]
    | null;
  highlights: { componentUid: string; title: string | null; description: string | null }[] | null;
}

/** What one read returns; `pageAboutMe` is `null` while the type is not published. */
export interface PageAboutMeData {
  pageAboutMe: PageAboutMeContent | null;
  /** `null` while `page-project-personal` is not published (AM-5). */
  pageProjectPersonal?: PageProjectPersonalContent | null;
  /** `null` while `page-projects` is not published: the list page is then a 404, so no link goes to it (AM-9). */
  pageProjects?: { title: string | null } | null;
  /** `meta.total` counts every published project, not only the twelve read. */
  pageProjectList: { data: PageAboutMeProject[]; meta?: { total: number } | null } | null;
}

export interface HeroView {
  name: string | null;
  headline: string | null;
  introduction: string | null;
  portrait: AboutMeMedia | null;
  /** The button to the Projects section; `null` while that section is left out. */
  projectsButton: { label: string; href: string } | null;
  contactLabel: string | null;
  contactLinks: ShownFooterLink[];
}

export interface SelectedWorkView {
  title: string | null;
  readMore: string | null;
  projects: PageAboutMeProject[];
}

export interface MoreProjectsView {
  title: string | null;
  projects: PageAboutMeProject[];
  previousLabel: string | null;
  nextLabel: string | null;
  /** The link to the list with the number of published projects; `null` without its text. */
  allProjects: { label: string; total: number } | null;
}

export interface PersonalProjectStepView {
  componentUid: string;
  title: string | null;
  description: string | null;
  image: AboutMeMedia | null;
}

export interface PersonalProjectHighlightView {
  componentUid: string;
  title: string | null;
  description: string | null;
}

export interface PersonalProjectView {
  title: string | null;
  description: string | null;
  pageLink: { label: string; href: string } | null;
  repositoryLink: { label: string; href: string } | null;
  steps: PersonalProjectStepView[];
  highlights: PersonalProjectHighlightView[];
}

export interface SkillGroupView {
  name: string | null;
  description: string | null;
  skills: string[];
}

export interface SkillsView {
  title: string | null;
  groups: SkillGroupView[];
}

/** Selected work is the first two projects of the order (AM-4). */
export const SELECTED_WORK_COUNT = 2;

/** The hero, or `null` when it holds no name, headline or introduction (AM-9). */
export function heroOf(
  content: PageAboutMeContent,
  contact: { label: string | null; links: ShownFooterLink[] },
  hasProjects: boolean,
): HeroView | null {
  const { hero } = content;
  if (hero === null) return null;
  if (![hero.name, hero.headline, hero.introduction].some(hasText)) return null;
  const portrait = hero.portrait !== null && hasText(hero.portrait.url) ? hero.portrait : null;
  return {
    name: hasText(hero.name) ? hero.name : null,
    headline: hasText(hero.headline) ? hero.headline : null,
    introduction: hasText(hero.introduction) ? hero.introduction : null,
    portrait,
    projectsButton:
      hasProjects && hasText(hero.projectsButton)
        ? { label: hero.projectsButton, href: `#${ABOUT_ME_SECTION_ANCHORS.PROJECTS}` }
        : null,
    contactLabel: contact.label,
    contactLinks: contact.links,
  };
}

/** The first two shown projects, or `null` when none shows (AM-4, AM-9). */
export function selectedWorkOf(
  content: PageAboutMeContent,
  projects: readonly PageAboutMeProject[],
): SelectedWorkView | null {
  if (projects.length === 0) return null;
  return {
    title: hasText(content.projectsTitle) ? content.projectsTitle : null,
    readMore: hasText(content.readMore) ? content.readMore : null,
    projects: projects.slice(0, SELECTED_WORK_COUNT),
  };
}

/** The projects after Selected work, or `null` with two or fewer shown; the list link needs a published list page (AM-4, AM-9). */
export function moreProjectsOf(
  content: PageAboutMeContent,
  projects: readonly PageAboutMeProject[],
  total: number | null | undefined,
  isListPublished: boolean,
): MoreProjectsView | null {
  const more = projects.slice(SELECTED_WORK_COUNT);
  if (more.length === 0) return null;
  const { labels } = content;
  return {
    title: hasText(content.moreProjectsTitle) ? content.moreProjectsTitle : null,
    projects: more,
    previousLabel: hasText(labels?.previousCard) ? labels.previousCard : null,
    nextLabel: hasText(labels?.nextCard) ? labels.nextCard : null,
    allProjects:
      isListPublished && hasText(content.allProjectsButton)
        ? { label: content.allProjectsButton, total: total ?? projects.length }
        : null,
  };
}

/** The groups that have a skill, or `null` when none has (AM-6, AM-9). */
export function skillsOf(content: PageAboutMeContent): SkillsView | null {
  const groups = (content.skillGroups ?? [])
    .map((group) => ({
      name: hasText(group.name) ? group.name : null,
      description: hasText(group.description) ? group.description : null,
      skills: namesOf(group.skills),
    }))
    .filter((group) => group.skills.length > 0);
  if (groups.length === 0) return null;
  return { title: hasText(content.skillsTitle) ? content.skillsTitle : null, groups };
}

/**
 * The personal project band, or `null` when the type is not published or holds no title, text, step or
 * highlight (AM-5, AM-9). A link needs its label; the repository link also needs a safe address.
 */
export function personalProjectOf(
  content: PageProjectPersonalContent | null | undefined,
): PersonalProjectView | null {
  if (content === null || content === undefined) return null;
  const steps = (content.steps ?? [])
    .map((step) => ({
      componentUid: step.componentUid,
      title: hasText(step.title) ? step.title : null,
      description: hasText(step.description) ? step.description : null,
      image: step.image !== null && hasText(step.image.url) ? step.image : null,
    }))
    .filter((step) => step.title !== null || step.description !== null || step.image !== null);
  const highlights = (content.highlights ?? [])
    .map((highlight) => ({
      componentUid: highlight.componentUid,
      title: hasText(highlight.title) ? highlight.title : null,
      description: hasText(highlight.description) ? highlight.description : null,
    }))
    .filter((highlight) => highlight.title !== null || highlight.description !== null);
  const title = hasText(content.cardTitle) ? content.cardTitle : null;
  const description = hasText(content.cardDescription) ? content.cardDescription : null;
  if (title === null && description === null && steps.length === 0 && highlights.length === 0) {
    return null;
  }
  const repositoryAddress = safeLinkOf(content.repositoryLink);
  return {
    title,
    description,
    pageLink: hasText(content.pageButton)
      ? { label: content.pageButton, href: ABOUT_ME_PAGE_PATHS.PERSONAL }
      : null,
    repositoryLink:
      repositoryAddress !== null && hasText(content.repositoryLabel)
        ? { label: content.repositoryLabel, href: repositoryAddress }
        : null,
    steps,
    highlights,
  };
}
