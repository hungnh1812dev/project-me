import {
  datetimeToApi,
  datetimeToForm,
  jsonToApi,
  jsonToForm,
  numberToApi,
  numberToForm,
  pageMetadataCanonicalProblem,
  pageMetadataImageAddressProblem,
  pageMetadataLengthOf,
  pageMetadataTextProblem,
  pageMetadataToApi,
  pageMetadataToForm,
  textToApi,
  textToForm,
} from './FieldValues.rules';

describe('field values', () => {
  it('maps text and null both ways', () => {
    expect(textToForm(null)).toBe('');
    expect(textToForm('a')).toBe('a');
    expect(textToApi('')).toBeNull();
    expect(textToApi('a')).toBe('a');
  });

  it('maps numbers through text', () => {
    expect(numberToForm(12)).toBe('12');
    expect(numberToForm('12.50')).toBe('12.50');
    expect(numberToForm(null)).toBe('');
    expect(numberToApi('12')).toBe(12);
    expect(numberToApi('')).toBeNull();
    expect(numberToApi('12.5')).toBe(12.5);
    expect(numberToForm('9007199254740993')).toBe('9007199254740993');
  });

  it('round-trips a datetime through the local input format', () => {
    const iso = '2026-03-04T09:30:00.000Z';
    const local = datetimeToForm(iso);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(datetimeToApi(local)).toBe(iso);
    expect(datetimeToForm(null)).toBe('');
    expect(datetimeToApi('')).toBeNull();
    expect(datetimeToApi('nonsense')).toBeNull();
  });

  it('maps json to pretty text and back', () => {
    expect(jsonToForm(null)).toBe('');
    expect(jsonToApi('')).toBeNull();
    expect(jsonToApi(jsonToForm(['a', { b: 1 }]))).toEqual(['a', { b: 1 }]);
    expect(jsonToApi('{bad')).toBeNull();
  });
});

describe('page metadata values', () => {
  const stored = {
    title: 'Title',
    description: 'About',
    image: { url: 'https://cdn.example.com/a.png', alt: 'A portrait' },
    openGraph: { title: 'Share', description: 'Shared about' },
    canonical: '/about-me',
    noindex: true,
  };

  it('shows each stored key in its input and a missing one empty', () => {
    expect(pageMetadataToForm(stored)).toEqual({
      title: 'Title',
      description: 'About',
      shareTitle: 'Share',
      shareDescription: 'Shared about',
      imageUrl: 'https://cdn.example.com/a.png',
      imageAlt: 'A portrait',
      canonical: '/about-me',
      isHiddenFromSearch: true,
    });
    expect(pageMetadataToForm(null)).toEqual({
      title: '',
      description: '',
      shareTitle: '',
      shareDescription: '',
      imageUrl: '',
      imageAlt: '',
      canonical: '',
      isHiddenFromSearch: false,
    });
  });

  it('reopens the stored value unchanged', () => {
    expect(pageMetadataToApi(pageMetadataToForm(stored))).toEqual(stored);
  });

  it('sends no key for an empty input or a switch off, and null for an object with no key', () => {
    expect(
      pageMetadataToApi({ ...pageMetadataToForm(null), title: ' Hi ', imageAlt: 'x' }),
    ).toEqual({
      title: 'Hi',
      image: { alt: 'x' },
    });
    expect(pageMetadataToApi(pageMetadataToForm(null))).toBeNull();
    expect(pageMetadataToApi({ ...pageMetadataToForm(null), title: '   ' })).toBeNull();
  });
});

describe('page metadata checks', () => {
  it('counts code points of the trimmed text', () => {
    expect(pageMetadataLengthOf('  a😀 ')).toBe(2);
  });

  it('refuses a text over its cap or holding a line break', () => {
    expect(pageMetadataTextProblem('a'.repeat(70), 70)).toBeNull();
    expect(pageMetadataTextProblem('a'.repeat(71), 70)).toBe('tooLong');
    expect(pageMetadataTextProblem('one\ntwo', 160)).toBe('lineBreak');
    expect(pageMetadataTextProblem('  ', 70)).toBeNull();
  });

  it('accepts an https or site path image address and refuses the rest', () => {
    expect(pageMetadataImageAddressProblem('')).toBeNull();
    expect(pageMetadataImageAddressProblem('https://cdn.example.com/a.png')).toBeNull();
    expect(pageMetadataImageAddressProblem('/media/a.png')).toBeNull();
    for (const bad of [
      'http://x.example.com/a.png',
      'javascript:alert(1)',
      '//host/x',
      'https:///host',
      'https://user:pw@host/a',
      'a.png',
    ]) {
      expect(pageMetadataImageAddressProblem(bad)).toBe('notImageAddress');
    }
  });

  it('accepts a site path as canonical and refuses a full URL or a protocol-relative one', () => {
    expect(pageMetadataCanonicalProblem('/about-me')).toBeNull();
    expect(pageMetadataCanonicalProblem('https://example.com/about-me')).toBe('notSitePath');
    expect(pageMetadataCanonicalProblem('//host/x')).toBe('notSitePath');
    expect(pageMetadataCanonicalProblem('/a b')).toBe('notSitePath');
    expect(pageMetadataCanonicalProblem(`/${'a'.repeat(2048)}`)).toBe('tooLong');
  });
});
