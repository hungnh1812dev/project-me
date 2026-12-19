import { findActiveNavLink } from './NavActive.rules';

const NAVS = [
  { link: '/', subNavs: null },
  { link: '/portfolio', subNavs: [] },
  { link: '/blog', subNavs: null },
  { link: '/knowledge', subNavs: [{ link: '/knowledge/notes' }] },
];

describe('findActiveNavLink', () => {
  it('matches / only on the home path', () => {
    expect(findActiveNavLink(NAVS, '/')).toBe('/');
    expect(findActiveNavLink(NAVS, '/other')).toBeNull();
  });

  it('marks a section for its own path and nested paths', () => {
    expect(findActiveNavLink(NAVS, '/blog')).toBe('/blog');
    expect(findActiveNavLink(NAVS, '/blog/post-1')).toBe('/blog');
  });

  it('does not mark a section for a path that only shares its prefix', () => {
    expect(findActiveNavLink(NAVS, '/blogging')).toBeNull();
  });

  it('prefers the longest match over a shorter parent', () => {
    expect(findActiveNavLink(NAVS, '/knowledge/notes/a')).toBe('/knowledge/notes');
    expect(findActiveNavLink(NAVS, '/knowledge/other')).toBe('/knowledge');
  });

  it('keeps the first entry on a tie', () => {
    const tied = [
      { link: '/dup', subNavs: null },
      { link: '/dup', subNavs: null },
    ];
    expect(findActiveNavLink(tied, '/dup')).toBe('/dup');
  });

  it('never marks an external link, a link with a query or fragment, or an unsafe link', () => {
    const odd = [
      { link: 'https://example.com/blog', subNavs: null },
      { link: '/blog?tag=a', subNavs: null },
      { link: '/blog#top', subNavs: null },
      { link: 'javascript:alert(1)', subNavs: null },
      { link: null, subNavs: null },
    ];
    expect(findActiveNavLink(odd, '/blog')).toBeNull();
    expect(findActiveNavLink(odd, 'https://example.com/blog')).toBeNull();
  });

  it('returns null for no entries', () => {
    expect(findActiveNavLink([], '/')).toBeNull();
  });
});
