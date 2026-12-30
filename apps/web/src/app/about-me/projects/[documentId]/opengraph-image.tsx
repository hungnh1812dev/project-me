import { shareImageOfPageProject } from '../../../../views/project/PageProject';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function ShareImageProject(props: Parameters<typeof shareImageOfPageProject>[0]) {
  return shareImageOfPageProject(props);
}
