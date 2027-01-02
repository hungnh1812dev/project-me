/** Built-in words, in two groups: `LAST_RESORT_TEXT` shows when a part's own text cannot load (error and not-found pages, the header brand, `global-error`); `MOBILE_NAV_TEXT` names the nav drawer buttons. */
export const LAST_RESORT_TEXT = {
  appName: 'Abyss',
  signIn: 'Sign in',
  signOut: 'Sign out',
  accountMenu: 'Account menu',
  errorTitle: 'Something went wrong',
  errorDescription:
    'This page could not be loaded. Nothing was changed. Try again, or come back in a few minutes.',
  errorRetry: 'Try again',
  notFoundTitle: 'Page not found',
  notFoundDescription: 'There is nothing at this address. Check the link and try again.',
  noCvLive: 'No CV is live yet.',
  statusChecking: 'Checking',
  statusOperational: 'Operational',
  statusUnreachable: 'Unreachable',
  statusCheckAgain: 'Check again',
} as const;

/** Names of the mobile nav drawer buttons: always used, never loaded from the CMS (WEB-3, PS-6). */
export const MOBILE_NAV_TEXT = {
  openMenu: 'Open menu',
  closeMenu: 'Close menu',
} as const;

/** Headings and names inside the blocks of `/about-me/personal`, whose data holds no text for them (WEB-3, AM-15). */
export const PERSONAL_BLOCK_TEXT = {
  sampleDocument: 'Sample document',
  roles: 'Role',
  apiAnswer: 'What the API answers',
  messageTo: 'to',
} as const;

/** Names of the floating and header controls: always used, never loaded from the CMS (WEB-3). */
export const SITE_CONTROL_TEXT = {
  darkTheme: 'Dark theme',
  quickLinks: 'Quick links',
  backToTop: 'Back to top',
  skipToContent: 'Skip to content',
  gallery: 'Image gallery',
  showImage: 'Show image {n} of {count}',
  previousImage: 'Previous image',
  nextImage: 'Next image',
} as const;
