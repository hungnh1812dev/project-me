import PageStatus, { generateMetadata as viewMetadata } from '../../views/status/PageStatus';
import RoutePage, { generateMetadata } from './page';

vi.mock('../../views/status/PageStatus', () => ({
  default: vi.fn<() => null>(),
  generateMetadata: vi.fn<() => null>(),
}));

describe('status/page route', () => {
  it('is the status page view and nothing else', () => {
    expect(RoutePage).toBe(PageStatus);
  });

  it('exports the view metadata', () => {
    expect(generateMetadata).toBe(viewMetadata);
  });
});
