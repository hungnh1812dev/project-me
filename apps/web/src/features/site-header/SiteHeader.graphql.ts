export interface HeaderNavLink {
  title: string | null;
  link: string | null;
}

export interface HeaderNav extends HeaderNavLink {
  subNavs: HeaderNavLink[] | null;
}

export interface HeaderIcon {
  url: string | null;
  thumbnailUrl: string | null;
}

export interface HeaderContent {
  appName: string | null;
  appIcon: HeaderIcon | null;
  navs: HeaderNav[] | null;
  author: { btnLoginText: string | null; btnLogoutText: string | null } | null;
  /** The site's page metadata (WEB-16 layer 3), checked by the page metadata owner; the query selects it with ABM-23. */
  metadata?: unknown;
}

export interface SiteHeader {
  header: HeaderContent;
}

/** The header with its text. */
export const SITE_HEADER_QUERY = `query SiteHeader {
header {
    appName
    appIcon {
      url
      thumbnailUrl
    }
    navs {
      title
      link
      subNavs {
        title
        link
      }
    }
    author {
      btnLoginText
      btnLogoutText
    }
  }
}`;
