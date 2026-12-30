import PageProjects from '../../../views/projects/PageProjects';
import RoutePage from './page';

vi.mock('../../../views/projects/PageProjects', () => ({ default: vi.fn<() => null>() }));

describe('about-me/projects/page route', () => {
  it('is the project list view and nothing else', () => {
    expect(RoutePage).toBe(PageProjects);
  });
});
