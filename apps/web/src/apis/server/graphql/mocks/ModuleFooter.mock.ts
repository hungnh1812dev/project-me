/** Mock answer of the `ModuleFooter` operation: sample footer text with placeholder links only. */
export const MODULE_FOOTER_MOCK = {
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
