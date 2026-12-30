import { shareImageOfPageProject } from '../../../../views/project/PageProject';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
/** Drawn from live content, so never prerendered at build time. */
export const dynamic = 'force-dynamic';

export default function ShareImageProject(props: Parameters<typeof shareImageOfPageProject>[0]) {
  return shareImageOfPageProject(props);
}
