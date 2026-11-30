/** Mock answer of the `SiteHeader` operation: the header text the site showed before it came from the API. */
export const SITE_HEADER_MOCK = {
  header: {
    appName: 'Abyss',
    appIcon: null,
    navs: [
      { title: 'Home', link: '/', subNavs: [] },
      { title: 'Portfolio', link: '/portfolio', subNavs: [] },
      { title: 'Blog', link: '/blog', subNavs: [] },
      { title: 'Knowledge', link: '/knowledge', subNavs: [] },
      { title: 'Status', link: '/status', subNavs: [] },
    ],
    author: { btnLoginText: 'Sign in', btnLogoutText: 'Sign out' },
  },
} as const;
