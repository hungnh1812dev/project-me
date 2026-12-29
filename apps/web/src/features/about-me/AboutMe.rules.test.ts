import { PAGE_ABOUT_ME_MOCK } from '@/apis/server/graphql/mocks/PageAboutMe.mock';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';

import { documentIdOf, plainTextOf, safeLinkOf, shownProjectsOf } from './AboutMe.rules';

describe('safeLinkOf', () => {
  it('keeps an http(s) address and a same-origin path, trimmed', () => {
    expect(safeLinkOf(' https://example.com/x ')).toBe('https://example.com/x');
    expect(safeLinkOf('/about-me')).toBe('/about-me');
  });

  it('drops an empty value and an unsafe one', () => {
    expect(safeLinkOf(null)).toBeNull();
    expect(safeLinkOf('  ')).toBeNull();
    expect(safeLinkOf('javascript:alert(1)')).toBeNull();
    expect(safeLinkOf('//evil.example')).toBeNull();
    expect(safeLinkOf('data:text/html,x')).toBeNull();
  });
});

describe('plainTextOf', () => {
  it('gives an empty text for null, undefined and a value with no text', () => {
    expect(plainTextOf(null)).toBe('');
    expect(plainTextOf(undefined)).toBe('');
    expect(plainTextOf('<p> </p><p><br></p>')).toBe('');
  });

  it('removes nested tags and keeps the words apart', () => {
    expect(
      plainTextOf(
        '<p>One <strong>bold <em>and slanted</em></strong></p><ul><li>two</li><li>three</li></ul>',
      ),
    ).toBe('One bold and slanted two three');
  });

  it('removes a tag with attributes', () => {
    expect(plainTextOf('<p><a href="https://example.com" target="_blank">link</a>.</p>')).toBe(
      'link.',
    );
  });

  it('decodes named, decimal and hex entities', () => {
    expect(plainTextOf('<p>Tom &amp; Jerry &quot;ok&quot; &#39;x&#39; &#x41; &nbsp;end</p>')).toBe(
      'Tom & Jerry "ok" \'x\' A end',
    );
  });

  it('decodes once, so an encoded tag stays text and is not read as a tag', () => {
    expect(plainTextOf('<p>&lt;b&gt;bold&lt;/b&gt; and &amp;lt;</p>')).toBe('<b>bold</b> and &lt;');
  });

  it('keeps an unknown or out-of-range entity as written', () => {
    expect(plainTextOf('<p>&unknown; &#0; &#99999999;</p>')).toBe('&unknown; &#0; &#99999999;');
  });

  it('collapses runs of white space', () => {
    expect(plainTextOf('<p>a\n\n   b\t c</p>')).toBe('a b c');
  });
});

describe('ABOUT_ME_PAGE_PATHS', () => {
  it('names the four pages', () => {
    expect(ABOUT_ME_PAGE_PATHS.ABOUT_ME).toBe('/about-me');
    expect(ABOUT_ME_PAGE_PATHS.PROJECTS).toBe('/about-me/projects');
    expect(ABOUT_ME_PAGE_PATHS.PERSONAL).toBe('/about-me/personal');
    expect(ABOUT_ME_PAGE_PATHS.project('abc')).toBe('/about-me/projects/abc');
  });

  it('encodes the document id so it cannot leave its segment', () => {
    expect(ABOUT_ME_PAGE_PATHS.project('a/b?c')).toBe('/about-me/projects/a%2Fb%3Fc');
  });
});

describe('about-me mocks (WEB-5)', () => {
  const projects = PAGE_PROJECT_MOCK.pageProjectList.data;

  it('holds 13 projects in sortOrder with unique ids, so the two, the slider of ten and one more all show', () => {
    expect(projects).toHaveLength(13);
    expect(projects.map((project) => project.sortOrder)).toEqual(
      Array.from({ length: 13 }, (_, index) => index + 1),
    );
    expect(new Set(projects.map((project) => project.documentId)).size).toBe(13);
  });

  it('has one project with no work, link or cover', () => {
    const bare = projects.filter(
      (project) => project.work.length === 0 && project.liveLink === null && project.cover === null,
    );
    expect(bare).toHaveLength(1);
  });

  it('holds the four groups of skills and the labels the project pages use', () => {
    expect(PAGE_ABOUT_ME_MOCK.pageAboutMe.skillGroups).toHaveLength(4);
    expect(PAGE_ABOUT_ME_MOCK.pageAboutMe.labels.nextProject).not.toBe('');
  });

  it('keeps the list and personal mocks complete and every mock link safe', () => {
    expect(PAGE_PROJECTS_MOCK.pageProjects.title).not.toBe('');
    expect(
      safeLinkOf(PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal.repositoryLink),
    ).not.toBeNull();
    expect(
      projects.every((project) => project.liveLink === null || safeLinkOf(project.liveLink)),
    ).toBe(true);
  });

  it('uses no figure of a company project, team size or company name in the text', () => {
    const text = JSON.stringify([
      PAGE_ABOUT_ME_MOCK,
      PAGE_PROJECT_MOCK,
      PAGE_PROJECT_PERSONAL_MOCK,
    ]);
    expect(text).not.toMatch(/\d+\s?(?:%|users|visitors|developers|engineers)|team of/i);
  });
});

describe('shownProjectsOf', () => {
  const project = (name: string | null, sortOrder: number | null) => ({ name, sortOrder });

  it('keeps only projects with a name, lowest sortOrder first, none last', () => {
    const shown = shownProjectsOf([
      project('C', null),
      project('B', 2),
      project(' ', 0),
      project(null, 1),
      project('A', 1),
    ]);
    expect(shown.map(({ name }) => name)).toEqual(['A', 'B', 'C']);
  });

  it('keeps the listed order of two projects with the same sortOrder', () => {
    const shown = shownProjectsOf([project('Older', 1), project('Newer', 1)]);
    expect(shown.map(({ name }) => name)).toEqual(['Older', 'Newer']);
  });

  it('does not change its input and answers an empty list for none', () => {
    const list = [project('B', 2), project('A', 1)];
    shownProjectsOf(list);
    expect(list[0]?.name).toBe('B');
    expect(shownProjectsOf(null)).toEqual([]);
    expect(shownProjectsOf(undefined)).toEqual([]);
  });
});

describe('documentIdOf', () => {
  it('returns a UUID as it is', () => {
    const id = '0b4f8c1e-6d2a-4c3b-8e9f-1a2b3c4d5e6f';
    expect(documentIdOf(id)).toBe(id);
  });

  it('is null for anything else', () => {
    for (const value of [
      '',
      'abc',
      '../x',
      `${'a'.repeat(8)}-aaaa-aaaa-aaaa-${'a'.repeat(12)}/`,
      5,
      null,
      undefined,
    ]) {
      expect(documentIdOf(value)).toBeNull();
    }
  });
});
