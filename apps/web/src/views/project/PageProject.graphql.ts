import {
  MEDIA_QUERY_FIELDS,
  safeLinkOf,
  shownProjectsOf,
  type AboutMeLabels,
  type AboutMeProject,
} from '@/features/about-me';
import {
  PAGE_METADATA_SELECTION,
  type PageMetadataRead,
} from '@/features/page-metadata/PageMetadata.graphql';
import { hasText, namesOf } from '@/lib/text/TextTemplate.rules';

/** The most projects read to find the next one; the content API's page size limit. */
export const PAGE_PROJECT_ORDER_SIZE = 100;

/** One project page (AM-7): its document, the labels, the list type's presence and the order of every project. */
export const PAGE_PROJECT_QUERY = `query PageProject($documentId: ID!) {
  pageAboutMe {
    labels {
      role
      technologies
      challenge
      approach
      outcome
      work
      openLiveSite
      allProjects
      nextProject
    }
  }
  pageProjects {
    title
  }
  pageProject(documentId: $documentId) {
    documentId
    name
    sortOrder
    summary
    introduction
    role
    liveLink
    cover {
      ${MEDIA_QUERY_FIELDS}
    }
    techStack
    challenge
    approach
    outcome
    images {
      image {
        ${MEDIA_QUERY_FIELDS}
      }
      caption
    }
    work {
      title
      description
    }
    ${PAGE_METADATA_SELECTION}
  }
  pageProjectList(pageSize: ${PAGE_PROJECT_ORDER_SIZE}, sort: [{ field: sortOrder, direction: ASC }, { field: createdAt, direction: ASC }]) {
    data {
      documentId
      name
      sortOrder
    }
  }
}`;

/** The address of every project page and whether it is hidden from search (AM-11, PS-20): the same list and order as the page's own, no labels or list-page read. */
export const PROJECT_PAGES_QUERY = `query ProjectPages {
  pageProjectList(pageSize: ${PAGE_PROJECT_ORDER_SIZE}, sort: [{ field: sortOrder, direction: ASC }, { field: createdAt, direction: ASC }]) {
    data {
      documentId
      name
      sortOrder
      hideSearchEngine
    }
  }
}`;

export interface ProjectPagesData {
  pageProjectList: {
    data: (Pick<AboutMeProject, 'documentId' | 'name' | 'sortOrder'> & {
      hideSearchEngine?: boolean | null;
    })[];
  } | null;
}

type ProjectPageLabelKey = Exclude<keyof AboutMeLabels, 'previousCard' | 'nextCard'>;
type ProjectPageLabels = Pick<AboutMeLabels, ProjectPageLabelKey>;

export interface PageProjectData {
  pageAboutMe: { labels: ProjectPageLabels | null } | null;
  /** `null` while `page-projects` is not published: no link goes to the list then (AM-9). */
  pageProjects: { title: string | null } | null;
  pageProject: (AboutMeProject & PageMetadataRead) | null;
  pageProjectList: { data: Pick<AboutMeProject, 'documentId' | 'name' | 'sortOrder'>[] } | null;
}

export type ProjectLabels = Record<ProjectPageLabelKey, string | null>;

export interface ProjectView {
  documentId: string;
  name: string;
  summary: string | null;
  introduction: string | null;
  cover: AboutMeProject['cover'];
  role: string | null;
  technologies: string[];
  liveLink: string | null;
  challenge: string | null;
  approach: string | null;
  outcome: string | null;
  images: { key: string; image: NonNullable<AboutMeProject['cover']>; caption: string | null }[];
  work: { key: string; title: string | null; description: string | null }[];
  labels: ProjectLabels;
  /** The link back to the list, left out while the list page is not published. */
  hasListLink: boolean;
  /** The list page's title, for the breadcrumb; `null` while the list is not published or has none. */
  listTitle: string | null;
  next: { documentId: string; name: string } | null;
  /** This project's own stored `metadata` and `hideSearchEngine`, read again by the metadata owner (WEB-16). */
  metadata: unknown;
  hideSearchEngine: boolean | null;
}

const LABEL_KEYS = [
  'role',
  'technologies',
  'challenge',
  'approach',
  'outcome',
  'work',
  'openLiveSite',
  'allProjects',
  'nextProject',
] as const satisfies readonly ProjectPageLabelKey[];

function labelsOf(labels: ProjectPageLabels | null): ProjectLabels {
  const pick = (key: ProjectPageLabelKey): string | null => {
    const value = labels?.[key];
    return hasText(value) ? value : null;
  };
  return Object.fromEntries(LABEL_KEYS.map((key) => [key, pick(key)])) as ProjectLabels;
}

/**
 * The project after this one in the order of `sortOrder`, the first after the last; `null` with one
 * shown project or when this one is not among them (AM-7).
 */
export function nextProjectOf(
  documentId: string,
  list: PageProjectData['pageProjectList'],
): { documentId: string; name: string } | null {
  const shown = shownProjectsOf(list?.data);
  const index = shown.findIndex((project) => project.documentId === documentId);
  if (index === -1 || shown.length < 2) return null;
  const next = shown[(index + 1) % shown.length];
  return next !== undefined && hasText(next.name)
    ? { documentId: next.documentId, name: next.name }
    : null;
}

/** The page of one project, or `null` for an unknown, unpublished or nameless one (AM-7, AM-9). Empty parts become `null` or an empty list. */
export function projectViewOf(data: Partial<PageProjectData>): ProjectView | null {
  const project = data.pageProject;
  if (project === null || project === undefined || !hasText(project.name)) return null;
  return {
    documentId: project.documentId,
    name: project.name,
    summary: hasText(project.summary) ? project.summary : null,
    introduction: hasText(project.introduction) ? project.introduction : null,
    cover: project.cover,
    role: hasText(project.role) ? project.role : null,
    technologies: namesOf(project.techStack),
    liveLink: safeLinkOf(project.liveLink),
    challenge: hasText(project.challenge) ? project.challenge : null,
    approach: hasText(project.approach) ? project.approach : null,
    outcome: hasText(project.outcome) ? project.outcome : null,
    images: (project.images ?? []).flatMap((item, index) =>
      item.image !== null && hasText(item.image.url)
        ? [
            {
              key: `${index}-${item.image.url}`,
              image: item.image,
              caption: hasText(item.caption) ? item.caption : null,
            },
          ]
        : [],
    ),
    work: (project.work ?? []).flatMap((item, index) =>
      hasText(item.title) || hasText(item.description)
        ? [
            {
              key: `${index}-${item.title ?? ''}`,
              title: hasText(item.title) ? item.title : null,
              description: hasText(item.description) ? item.description : null,
            },
          ]
        : [],
    ),
    labels: labelsOf(data.pageAboutMe?.labels ?? null),
    hasListLink: data.pageProjects !== null && data.pageProjects !== undefined,
    listTitle: hasText(data.pageProjects?.title) ? data.pageProjects.title : null,
    next: nextProjectOf(project.documentId, data.pageProjectList ?? null),
    metadata: project.metadata ?? null,
    hideSearchEngine: project.hideSearchEngine ?? null,
  };
}
