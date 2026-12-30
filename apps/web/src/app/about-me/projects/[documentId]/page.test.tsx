import PageProject from '../../../../views/project/PageProject';
import RoutePage from './page';

vi.mock('../../../../views/project/PageProject', () => ({ default: vi.fn<() => null>() }));

describe('about-me/projects/[documentId]/page route', () => {
  it('is the project view and nothing else', () => {
    expect(RoutePage).toBe(PageProject);
  });
});
