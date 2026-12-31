import {
  PAGE_METADATA_SELECTION,
  type PageMetadataRead,
} from '@/features/page-metadata/PageMetadata.graphql';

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

export interface HeaderContent extends PageMetadataRead {
  appName: string | null;
  appIcon: HeaderIcon | null;
  navs: HeaderNav[] | null;
  author: { btnLoginText: string | null; btnLogoutText: string | null } | null;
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
    ${PAGE_METADATA_SELECTION}
  }
}`;
