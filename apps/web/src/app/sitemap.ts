import { readSitemap } from '@/features/crawler-files/CrawlerFiles.server';

import { livePathsOfAboutMe } from '../views/about-me/PageAboutMe.data';
import { livePathsOfHome } from '../views/home/PageHome';
import { livePathsOfProjectPersonal } from '../views/project-personal/PageProjectPersonal';
import { livePathsOfProjectPages } from '../views/project/PageProject';
import { livePathsOfProjects } from '../views/projects/PageProjects';
import { livePathsOfStatus } from '../views/status/PageStatus';

/** The pages that can be unpublished list themselves here (AM-11); a new one is one source. */
export default function sitemap() {
  return readSitemap([
    livePathsOfHome,
    livePathsOfStatus,
    livePathsOfAboutMe,
    livePathsOfProjects,
    livePathsOfProjectPersonal,
    livePathsOfProjectPages,
  ]);
}
