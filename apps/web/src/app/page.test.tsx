import PageHome, { generateMetadata as viewMetadata } from '../views/home/PageHome';
import RoutePage, { generateMetadata } from './page';

vi.mock('../views/home/PageHome', () => ({
  default: vi.fn<() => null>(),
  generateMetadata: vi.fn<() => null>(),
}));

describe('page route', () => {
  it('is the home page view and nothing else', () => {
    expect(RoutePage).toBe(PageHome);
  });

  it('exports the view metadata', () => {
    expect(generateMetadata).toBe(viewMetadata);
  });
});
