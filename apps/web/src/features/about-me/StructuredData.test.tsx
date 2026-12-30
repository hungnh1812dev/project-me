import { render } from '@testing-library/react';

import { getServerEnv } from '@/config/env/Server.env';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';

import {
  breadcrumbJsonLd,
  breadcrumbOf,
  jsonLdTextOf,
  profilePageJsonLd,
  StructuredData,
} from './StructuredData';

vi.mock('@/config/env/Server.env', () => ({
  getServerEnv: vi.fn<() => Pick<ReturnType<typeof getServerEnv>, 'webOrigin'>>(() => ({
    webOrigin: 'https://domain.example',
  })),
  allowedImageOrigins: vi.fn<() => string[]>(() => []),
}));
vi.mock('@/features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));

const PAGE_URL = 'https://domain.example/about-me';

describe('jsonLdTextOf', () => {
  it('escapes every character that could close or open a tag', () => {
    const text = jsonLdTextOf({ name: '</script><img src=x onerror=1> & \u2028' });
    expect(text).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(text)).toEqual({ name: '</script><img src=x onerror=1> & \u2028' });
  });
});

describe('StructuredData', () => {
  it('renders one ld+json script whose text parses back and cannot end its tag', () => {
    const { container } = render(<StructuredData data={{ name: 'a</script><b>' }} />);
    const scripts = container.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    expect(JSON.parse(scripts[0]!.textContent)).toEqual({ name: 'a</script><b>' });
    expect(container.querySelectorAll('b')).toHaveLength(0);
  });
});

describe('profilePageJsonLd', () => {
  const person = {
    name: 'Tran Minh Anh',
    jobTitle: 'Senior frontend developer',
    links: [
      { url: 'mailto:hello@example.com' },
      { url: 'https://www.linkedin.com/in/example' },
      { url: 'https://github.com/example' },
      { url: 'https://evil.example/github.com' },
      { url: 'http://github.com/insecure' },
      { url: 'not a url' },
    ],
    skills: ['React', 'TypeScript'],
  };

  it('holds a ProfilePage with a Person: name, job title, profile links and skills', () => {
    expect(profilePageJsonLd({ url: PAGE_URL, person })).toEqual({
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: PAGE_URL,
      mainEntity: {
        '@type': 'Person',
        name: 'Tran Minh Anh',
        jobTitle: 'Senior frontend developer',
        url: PAGE_URL,
        sameAs: ['https://www.linkedin.com/in/example', 'https://github.com/example'],
        knowsAbout: ['React', 'TypeScript'],
      },
    });
  });

  it('holds no e-mail, phone, address, employer or birth date', () => {
    const text = jsonLdTextOf(profilePageJsonLd({ url: PAGE_URL, person }));
    expect(text).not.toMatch(/mailto|@example\.com|telephone|email|address|worksFor|birthDate/i);
  });

  it('leaves out the parts that have no value', () => {
    const data = profilePageJsonLd({
      url: PAGE_URL,
      person: { name: null, jobTitle: ' ', links: [], skills: [] },
    });
    expect(data.mainEntity).toEqual({ '@type': 'Person', url: PAGE_URL });
  });
});

describe('breadcrumbJsonLd', () => {
  it('numbers the trail from 1', () => {
    expect(
      breadcrumbJsonLd([
        { name: 'Site', url: PAGE_URL },
        { name: 'Projects', url: `${PAGE_URL}/projects` },
      ]),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Site', item: PAGE_URL },
        { '@type': 'ListItem', position: 2, name: 'Projects', item: `${PAGE_URL}/projects` },
      ],
    });
  });
});

describe('breadcrumbOf', () => {
  it('lists the site name at /about-me, then each named step, as absolute addresses', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: { appName: 'Site' },
    } as Awaited<ReturnType<typeof loadSiteHeader>>);
    const data = await breadcrumbOf([
      { name: 'Projects', path: '/about-me/projects' },
      { name: null, path: '/skipped' },
    ]);
    expect(data).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Site', item: `${PAGE_URL}` },
        { position: 2, name: 'Projects', item: `${PAGE_URL}/projects` },
      ],
    });
  });

  it('falls back to the last-resort site name', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    expect(await breadcrumbOf([])).toMatchObject({ itemListElement: [{ name: 'Abyss' }] });
  });
});
