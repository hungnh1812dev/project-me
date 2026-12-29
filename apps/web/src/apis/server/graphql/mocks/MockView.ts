import { FOOTER_MOCK } from './Footer.mock';
import { MODULE_CONSENT_MOCK } from './ModuleConsent.mock';
import { MODULE_STATUS_MOCK } from './ModuleStatus.mock';
import { NOT_FOUND_PAGE_MOCK } from './NotFoundPage.mock';
import { PAGE_ABOUT_ME_MOCK } from './PageAboutMe.mock';
import { PAGE_CV_MOCK } from './PageCv.mock';
import { PAGE_PROJECT_MOCK } from './PageProject.mock';
import { PAGE_PROJECT_PERSONAL_MOCK } from './PageProjectPersonal.mock';
import { PAGE_PROJECTS_MOCK } from './PageProjects.mock';
import { SIGN_IN_MOCK } from './SignIn.mock';
import { SITE_HEADER_MOCK } from './SiteHeader.mock';

/**
 * Mock answers by mock key: one entry per query, each the GraphQL `data` of that query.
 * Mock files hold plain data and import nothing; only `MockFallback.server.ts` loads this file.
 */
export const MOCK_VIEW = {
  'site-header': SITE_HEADER_MOCK,
  'sign-in': SIGN_IN_MOCK,
  'not-found-page': NOT_FOUND_PAGE_MOCK,
  'module-consent': MODULE_CONSENT_MOCK,
  footer: FOOTER_MOCK,
  'module-status': MODULE_STATUS_MOCK,
  'page-about-me': {
    ...PAGE_ABOUT_ME_MOCK,
    ...PAGE_PROJECT_MOCK,
    ...PAGE_PROJECT_PERSONAL_MOCK,
    ...PAGE_PROJECTS_MOCK,
  },
  'page-projects': {
    ...PAGE_PROJECTS_MOCK,
    ...PAGE_PROJECT_MOCK,
  },
  'page-project-personal': PAGE_PROJECT_PERSONAL_MOCK,
  'page-project': {
    pageAboutMe: { labels: PAGE_ABOUT_ME_MOCK.pageAboutMe.labels },
    pageProjects: PAGE_PROJECTS_MOCK.pageProjects,
    pageProject: PAGE_PROJECT_MOCK.pageProjectList.data[0],
    pageProjectList: PAGE_PROJECT_MOCK.pageProjectList,
  },
  'cv-common-text': { cvCommonText: PAGE_CV_MOCK.cvCommonText },
};

export type MockKey = keyof typeof MOCK_VIEW;
