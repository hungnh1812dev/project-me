import { MEDIA_QUERY_FIELDS, shownProjectsOf, type AboutMeProject } from '@/features/about-me';
import {
  PAGE_METADATA_SELECTION,
  type PageMetadataRead,
} from '@/features/page-metadata/PageMetadata.graphql';
import { hasText } from '@/lib/text/TextTemplate.rules';

/** The most projects the list reads; the content API's page size limit. */
export const PAGE_PROJECTS_PAGE_SIZE = 100;

/** The `/about-me/projects` content (AM-20): the page type and every project in their place, in one read. */
export const PAGE_PROJECTS_QUERY = `query PageProjects {
  pageProjects {
    title
    introduction
    backLabel
    ${PAGE_METADATA_SELECTION}
  }
  pageProjectList(pageSize: ${PAGE_PROJECTS_PAGE_SIZE}, sort: [{ field: sortOrder, direction: ASC }, { field: createdAt, direction: ASC }]) {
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
    }
  }
}`;

export type PageProjectsRow = Pick<
  AboutMeProject,
  'documentId' | 'name' | 'sortOrder' | 'summary' | 'role' | 'cover' | 'techStack'
>;

export interface PageProjectsData {
  /** `null` while `page-projects` is not published. */
  pageProjects:
    | ({
        title: string | null;
        introduction: string | null;
        backLabel: string | null;
      } & PageMetadataRead)
    | null;
  pageProjectList: { data: PageProjectsRow[] } | null;
}

export interface ProjectsView {
  title: string | null;
  introduction: string | null;
  backLabel: string | null;
  projects: PageProjectsRow[];
  /** The page's stored `metadata` and `hideSearchEngine`, read again by the metadata owner (WEB-16). */
  metadata: unknown;
  hideSearchEngine: boolean | null;
}

/** The list page, or `null` while the type is not published or no project shows (AM-9, AM-20). */
export function projectsViewOf(data: Partial<PageProjectsData>): ProjectsView | null {
  const { pageProjects } = data;
  if (pageProjects === null || pageProjects === undefined) return null;
  const projects = shownProjectsOf(data.pageProjectList?.data);
  if (projects.length === 0) return null;
  return {
    title: hasText(pageProjects.title) ? pageProjects.title : null,
    introduction: hasText(pageProjects.introduction) ? pageProjects.introduction : null,
    backLabel: hasText(pageProjects.backLabel) ? pageProjects.backLabel : null,
    projects,
    metadata: pageProjects.metadata ?? null,
    hideSearchEngine: pageProjects.hideSearchEngine ?? null,
  };
}
