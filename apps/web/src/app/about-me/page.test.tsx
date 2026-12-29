import PageAboutMe from '../../views/about-me/PageAboutMe';
import RoutePage from './page';

vi.mock('../../views/about-me/PageAboutMe', () => ({ default: vi.fn<() => null>() }));

describe('about-me/page route', () => {
  it('is the about-me page view and nothing else', () => {
    expect(RoutePage).toBe(PageAboutMe);
  });
});
