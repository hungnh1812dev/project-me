import 'server-only';

import { cache } from 'react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';

import {
  PAGE_PROJECTS_QUERY,
  projectsViewOf,
  type PageProjectsData,
  type ProjectsView,
} from './PageProjects.graphql';

/** The list page, or `null` for the not-found page. A failed read throws to the error page (AM-9). One read per render. */
export const loadPageProjects = cache(async (): Promise<ProjectsView | null> => {
  const data = await executeGraphql<Partial<PageProjectsData>>(PAGE_PROJECTS_QUERY, {
    mock: 'page-projects',
  });
  return projectsViewOf(data);
});
