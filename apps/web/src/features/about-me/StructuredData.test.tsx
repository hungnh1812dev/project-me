import { render } from '@testing-library/react';

import {
  breadcrumbJsonLd,
  jsonLdTextOf,
  profilePageJsonLd,
  StructuredData,
} from './StructuredData';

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
