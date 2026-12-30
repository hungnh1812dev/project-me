const WORK_ITEM = {
  componentUid: 'work-1',
  title: 'Search and filters',
  description: '<p>Result lists that stay fast with many rows.</p>',
};

const PROJECT_NAMES = [
  'Harbor Console',
  'Ledger Light',
  'Trail Notes',
  'Pixel Garden',
  'Signal Board',
  'Quiet Mail',
  'Orbit Planner',
  'Field Guide',
  'Lantern Docs',
  'Mosaic Gallery',
  'Tidepool Metrics',
  'Paper Planes',
  'Sketch Archive',
] as const;

const LAST_INDEX = PROJECT_NAMES.length - 1;

function sampleProject(name: string, index: number) {
  const isBare = index === LAST_INDEX;
  return {
    documentId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    name,
    sortOrder: index + 1,
    summary: `${name} is a sample project used only to fill this page.`,
    introduction: `<p>${name} is a sample project. Its text here is made up.</p>`,
    role: isBare ? null : 'Developer',
    liveLink: isBare ? null : 'https://example.com',
    cover: isBare ? null : { url: null, alt: `A screenshot of ${name}`, width: 1600, height: 1000 },
    techStack: ['TypeScript', 'React', 'PostgreSQL'],
    challenge: '<p>Keeping a large screen readable on a small one.</p>',
    approach: '<p>One layout for every width, with the content in the same order.</p>',
    outcome: '<p>It shipped, and the owner changes its text without a developer.</p>',
    images: [],
    work: isBare ? [] : [WORK_ITEM],
  };
}

/** Mock answer for the `page-project` collection: 13 sample projects, the last with no work, link or cover. */
export const PAGE_PROJECT_MOCK = {
  pageProjectList: {
    data: PROJECT_NAMES.map(sampleProject),
    meta: { page: 1, pageSize: PROJECT_NAMES.length, total: PROJECT_NAMES.length },
  },
} as const;
