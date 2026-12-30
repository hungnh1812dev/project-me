/** Text of the page metadata inputs shown inside a content type's form. */
export const PAGE_METADATA_COPY = {
  charactersUnit: 'characters',
  refusedByServer: 'The server refused these values. Check each text, address and length.',
  title: 'Title',
  titleHint: 'Left empty, the page keeps its own title.',
  description: 'Description',
  descriptionHint: 'Left empty, the page keeps its own description.',
  shareTitle: 'Share title',
  shareTitleHint: 'Left empty, a shared link uses the title above.',
  shareDescription: 'Share description',
  shareDescriptionHint: 'Left empty, a shared link uses the description above.',
  imageUrl: 'Share image address',
  imageUrlHint:
    'A full https address or a path on this site. Left empty, the page keeps its own share picture.',
  imageAlt: 'Share image alt text',
  imageAltHint: 'Describes the share image for people who cannot see it.',
  canonical: 'Canonical path',
  canonicalHint:
    'A path on this site, for example /about-me. Left empty, the page keeps its own address.',
  hideFromSearch: 'Hide from search engines',
  hideFromSearchHint:
    'Acts on the production site only. A hidden page is also left out of the sitemap.',
  problems: {
    tooLong: (max: number) => `Use at most ${max} characters.`,
    lineBreak: 'Use one line, with no line break.',
    notImageAddress: 'Enter a full https address or a path that starts with /.',
    notSitePath: 'Enter a path on this site that starts with a single /, for example /about-me.',
  },
} as const;
