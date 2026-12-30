import PageProjectPersonal from '../../../views/project-personal/PageProjectPersonal';
import RoutePage from './page';

vi.mock('../../../views/project-personal/PageProjectPersonal', () => ({
  default: vi.fn<() => null>(),
}));

describe('about-me/personal/page route', () => {
  it('is the personal project view and nothing else', () => {
    expect(RoutePage).toBe(PageProjectPersonal);
  });
});
