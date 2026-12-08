import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { MODULE_FOOTER_MOCK } from '@/apis/server/graphql/mocks/ModuleFooter.mock';

import {
  FOOTER_LINKS_MAX,
  MODULE_FOOTER_QUERY,
  shownFooterLinks,
  type FooterLink,
  type ModuleFooterText,
} from './ModuleFooter.graphql';

describeContentQueryContract({
  query: MODULE_FOOTER_QUERY,
  mockKey: 'module-footer',
  mockView: MOCK_VIEW,
});

describe('ModuleFooter query', () => {
  it('aliases moduleFooter as footerText and selects the texts and the links', () => {
    expect(MODULE_FOOTER_QUERY).toContain('footerText: moduleFooter');
    for (const field of ['description', 'linksTitle', 'copyright', 'label', 'url']) {
      expect(MODULE_FOOTER_QUERY).toContain(field);
    }
  });
});

const textWith = (links: FooterLink[] | null): ModuleFooterText => ({
  description: null,
  linksTitle: null,
  copyright: null,
  links,
});
const linkTo = (url: string, label = 'Label'): FooterLink => ({ label, url });

describe('shownFooterLinks', () => {
  it('returns no link for a null text, a null list and an empty list', () => {
    expect(shownFooterLinks(null)).toEqual([]);
    expect(shownFooterLinks(textWith(null))).toEqual([]);
    expect(shownFooterLinks(textWith([]))).toEqual([]);
  });

  it('keeps the mock links and flags a mail and an external link', () => {
    expect(shownFooterLinks(MODULE_FOOTER_MOCK.footerText as unknown as ModuleFooterText)).toEqual([
      { label: 'Email', url: 'mailto:hello@example.com', isMail: true, isExternal: false },
      { label: 'Project page', url: 'https://example.com', isMail: false, isExternal: true },
    ]);
  });

  it('keeps a same-origin path as neither mail nor external', () => {
    expect(shownFooterLinks(textWith([linkTo('/cv')]))).toEqual([
      { label: 'Label', url: '/cv', isMail: false, isExternal: false },
    ]);
  });

  it('drops an empty or missing label and an empty or missing url', () => {
    const links = [
      linkTo('https://example.com', '  '),
      { label: null, url: 'https://example.com' },
      linkTo(''),
      { label: 'No url', url: null },
    ];
    expect(shownFooterLinks(textWith(links))).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,x',
    'vbscript:x',
    '//evil.example',
    '/\\evil.example',
    'https://',
    'not a url',
    'mailto:',
    'mailto:a@example.com\nbcc:b@example.com',
    'mailto:a b@example.com',
  ])('drops the unsafe target %j', (url) => {
    expect(shownFooterLinks(textWith([linkTo(url)]))).toEqual([]);
  });

  it('keeps the stored order and shows at most 8 links', () => {
    const links = Array.from({ length: FOOTER_LINKS_MAX + 3 }, (_, index) =>
      linkTo(`https://example.com/${index}`, `Link ${index}`),
    );
    const shown = shownFooterLinks(textWith(links));
    expect(shown).toHaveLength(FOOTER_LINKS_MAX);
    expect(shown.map((link) => link.label)).toEqual(
      links.slice(0, FOOTER_LINKS_MAX).map((l) => l.label),
    );
  });

  it('counts only shown links toward the cap', () => {
    const links = [
      ...Array.from({ length: 5 }, () => linkTo('javascript:x')),
      ...Array.from({ length: FOOTER_LINKS_MAX }, (_, index) => linkTo(`/p${index}`)),
    ];
    expect(shownFooterLinks(textWith(links))).toHaveLength(FOOTER_LINKS_MAX);
  });
});
