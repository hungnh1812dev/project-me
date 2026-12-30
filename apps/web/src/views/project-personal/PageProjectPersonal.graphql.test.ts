import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';

import {
  projectPersonalViewOf,
  type PageProjectPersonalPageContent,
  type PageProjectPersonalSectionContent,
} from './PageProjectPersonal.graphql';

const TEXT_BLOCK = {
  componentUid: 'b',
  kind: 'text',
  body: '<p>Hello</p>',
  image: null,
  caption: null,
  data: null,
};

function section(
  overrides: Partial<PageProjectPersonalSectionContent>,
): PageProjectPersonalSectionContent {
  return {
    componentUid: 'id',
    anchor: 'one',
    menuGroup: null,
    menuTitle: null,
    title: 'One',
    blocks: [TEXT_BLOCK],
    ...overrides,
  };
}

function page(sections: PageProjectPersonalSectionContent[]): PageProjectPersonalPageContent {
  return {
    title: 'Title',
    introduction: '<p>Lead</p>',
    repositoryLabel: 'Repository',
    repositoryLink: 'https://example.com/repo',
    backLabel: 'Back',
    menuLabel: 'On this page',
    sections,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('projectPersonalViewOf (AM-13 to AM-15)', () => {
  it('is null while the type is not published or shows nothing', () => {
    expect(projectPersonalViewOf(null)).toBeNull();
    expect(projectPersonalViewOf({ ...page([]), title: ' ', introduction: null })).toBeNull();
  });

  it('keeps the sections in stored order with their blocks and the head links', () => {
    const view = projectPersonalViewOf(
      PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal as unknown as PageProjectPersonalPageContent,
    );
    expect(view?.sections.map((item) => item.anchor)).toEqual(
      PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal.sections.map((item) => item.anchor),
    );
    expect(view?.sections[0]?.blocks.map((block) => block.kind)).toEqual(['text', 'points']);
    expect(view?.sections.at(-1)?.blocks.map((block) => block.kind)).toEqual(['table']);
    expect(view?.back).toEqual({ label: 'About me', href: '/about-me' });
    expect(view?.repositoryLink?.href).toBe('https://example.com/abyss');
  });

  it('groups menu entries under a heading that starts where menuGroup changes', () => {
    const view = projectPersonalViewOf(
      page([
        section({ componentUid: '1', anchor: 'a', title: 'A', menuGroup: 'Product' }),
        section({
          componentUid: '2',
          anchor: 'b',
          title: 'B',
          menuTitle: 'Bee',
          menuGroup: 'Product',
        }),
        section({ componentUid: '3', anchor: 'c', title: 'C', menuGroup: 'Behind it' }),
      ]),
    );
    expect(view?.menu).toEqual([
      {
        heading: 'Product',
        entries: [
          { anchor: 'a', label: 'A' },
          { anchor: 'b', label: 'Bee' },
        ],
      },
      { heading: 'Behind it', entries: [{ anchor: 'c', label: 'C' }] },
    ]);
  });

  it.each(['site-home-link', 'Bad Anchor', 'UPPER', 'two--hyphens', '-lead', 'trail-', '', null])(
    'shows a section with the anchor %j in the page and leaves it out of the menu',
    (anchor) => {
      const view = projectPersonalViewOf(page([section({ anchor })]));
      expect(view?.sections).toHaveLength(1);
      expect(view?.sections[0]?.anchor).toBeNull();
      expect(view?.menu).toEqual([]);
    },
  );

  it('leaves both sections with the same anchor out of the menu and keeps the unique one', () => {
    const view = projectPersonalViewOf(
      page([
        section({ componentUid: '1', anchor: 'same', title: 'A' }),
        section({ componentUid: '2', anchor: 'same', title: 'B' }),
        section({ componentUid: '3', anchor: 'solo', title: 'C' }),
      ]),
    );
    expect(view?.sections.map((item) => item.anchor)).toEqual([null, null, 'solo']);
    expect(view?.menu.flatMap((group) => group.entries.map((entry) => entry.anchor))).toEqual([
      'solo',
    ]);
  });

  it('leaves a section with no title and no block out, and a titleless one out of the menu', () => {
    const view = projectPersonalViewOf(
      page([
        section({ componentUid: '1', anchor: 'empty', title: null, blocks: [] }),
        section({ componentUid: '2', anchor: 'nameless', title: null }),
      ]),
    );
    expect(view?.sections.map((item) => item.id)).toEqual(['2']);
    expect(view?.menu).toEqual([]);
  });

  it('draws text, image, points and table blocks and leaves out a block that fails, logging section and kind only', () => {
    const view = projectPersonalViewOf(
      page([
        section({
          title: 'Stack',
          blocks: [
            TEXT_BLOCK,
            {
              componentUid: 'i',
              kind: 'image',
              body: null,
              image: { url: '/f.png', alt: 'Shot', width: 4, height: 3 },
              caption: 'Caption',
              data: null,
            },
            {
              componentUid: 'p',
              kind: 'points',
              body: null,
              image: null,
              caption: null,
              data: { items: [{ title: 'Typed', text: 'Every field has a type.' }] },
            },
            {
              componentUid: 't',
              kind: 'table',
              body: null,
              image: null,
              caption: null,
              data: { rows: [['Language', 'TypeScript']] },
            },
            {
              ...TEXT_BLOCK,
              componentUid: 'bad-points',
              kind: 'points',
              data: { items: 'secret' },
            },
            { ...TEXT_BLOCK, componentUid: 'bad-table', kind: 'table', data: { rows: [['one']] } },
            { ...TEXT_BLOCK, componentUid: 'empty', body: '<p> </p>' },
            { ...TEXT_BLOCK, componentUid: 'unknown', kind: 'flow' },
          ],
        }),
      ]),
    );
    expect(view?.sections[0]?.blocks.map((block) => block.kind)).toEqual([
      'text',
      'image',
      'points',
      'table',
    ]);
    const lines = vi.mocked(console.warn).mock.calls.map((call) => String(call[0]));
    expect(lines).toHaveLength(4);
    expect(lines).toContain('[about-me] block left out: section "Stack", kind "points"');
    expect(lines.join()).not.toContain('secret');
  });

  it('shows the repository link only with a label and a safe address', () => {
    expect(
      projectPersonalViewOf({ ...page([section({})]), repositoryLink: 'javascript:alert(1)' })
        ?.repositoryLink,
    ).toBeNull();
    expect(
      projectPersonalViewOf({ ...page([section({})]), repositoryLabel: null })?.repositoryLink,
    ).toBeNull();
  });
});
