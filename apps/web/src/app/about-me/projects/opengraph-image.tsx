import { shareImageOfPageProjects } from '../../../views/projects/PageProjects';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function ShareImageProjects() {
  return shareImageOfPageProjects();
}
