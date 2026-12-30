import { shareImageOfPageAboutMe } from '../../views/about-me/PageAboutMe';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function ShareImageAboutMe() {
  return shareImageOfPageAboutMe();
}
