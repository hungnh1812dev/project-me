import 'server-only';

import { cache } from 'react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';

import {
  PAGE_PROJECT_QUERY,
  projectViewOf,
  type PageProjectData,
  type ProjectView,
} from './PageProject.graphql';

/** One project's page, or `null` for the not-found page. A failed read throws to the error page (AM-9). One read per render. */
export const loadPageProject = cache(async (documentId: string): Promise<ProjectView | null> => {
  const data = await executeGraphql<Partial<PageProjectData>>(PAGE_PROJECT_QUERY, {
    mock: 'page-project',
    variables: { documentId },
  });
  return projectViewOf(data);
});
