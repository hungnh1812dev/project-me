/** Mock answer for the `page-project-personal` type: the band on `/about-me` and the personal project page. */
export const PAGE_PROJECT_PERSONAL_MOCK = {
  pageProjectPersonal: {
    cardTitle: 'Harbor, a small content engine',
    cardDescription:
      '<p>A personal project: define a content type, write and publish an article, read it on the site.</p>',
    pageButton: 'Read the story',
    steps: [
      {
        componentUid: 'step-1',
        title: 'Define',
        description: 'Describe the fields of an article.',
        image: null,
      },
      {
        componentUid: 'step-2',
        title: 'Write',
        description: 'Fill it in and publish.',
        image: null,
      },
      {
        componentUid: 'step-3',
        title: 'Read',
        description: 'The article shows on the site.',
        image: null,
      },
    ],
    highlights: [
      {
        componentUid: 'highlight-1',
        title: 'Typed content',
        description: 'Every field has a type.',
      },
      {
        componentUid: 'highlight-2',
        title: 'Draft and publish',
        description: 'Nothing goes live by accident.',
      },
      {
        componentUid: 'highlight-3',
        title: 'One API',
        description: 'The site reads what the editor saves.',
      },
    ],
    title: 'Harbor',
    introduction: '<p>Harbor is a small content engine I build and run on my own.</p>',
    repositoryLabel: 'View the repository',
    repositoryLink: 'https://example.com/harbor',
    backLabel: 'Back to About me',
    menuLabel: 'On this page',
    sections: [
      {
        componentUid: 'section-1',
        anchor: 'overview',
        menuGroup: 'Product',
        menuTitle: 'Overview',
        title: 'Overview',
        blocks: [
          {
            componentUid: 'block-1',
            kind: 'text',
            body: '<p>Harbor keeps content and presentation apart.</p>',
            image: null,
            caption: null,
            data: null,
          },
        ],
      },
      {
        componentUid: 'section-2',
        anchor: 'built-with',
        menuGroup: 'Behind it',
        menuTitle: 'Built with',
        title: 'Built with',
        blocks: [
          {
            componentUid: 'block-2',
            kind: 'table',
            body: null,
            image: null,
            caption: null,
            data: { rows: [['Language', 'TypeScript']] },
          },
        ],
      },
    ],
  },
} as const;
