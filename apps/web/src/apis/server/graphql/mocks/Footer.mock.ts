/** Mock answer of the `Footer` operation: sample footer text with placeholder links only. */
export const FOOTER_MOCK = {
  footerText: {
    description: 'A personal site with a CV, notes and a few projects.',
    linksTitle: 'Get in touch',
    copyright: '© {year} Sample Site. All rights reserved.',
    links: [
      { label: 'Email', url: 'mailto:hello@example.com' },
      { label: 'Project page', url: 'https://example.com' },
    ],
  },
} as const;
