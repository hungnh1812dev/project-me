import { describe, expect, it } from 'vitest';

import { NAV_SECTION_IDS, NAV_SECTIONS } from './NavSections.constants';

describe('NAV_SECTIONS', () => {
  it('lists the leaf sections items can join', () => {
    expect([...NAV_SECTION_IDS]).toEqual([
      'singleTypes',
      'collectionTypes',
      'utilities',
      'systemSettings',
    ]);
  });

  it('gives every section a label', () => {
    expect(NAV_SECTIONS.every((section) => section.label.length > 0)).toBe(true);
  });

  it('gives an icon to sub-sections only, never to a section heading', () => {
    const subSections = NAV_SECTIONS.flatMap((section) =>
      'subSections' in section ? section.subSections : [],
    );
    expect(subSections.every((entry) => entry.icon !== undefined)).toBe(true);
    expect(NAV_SECTIONS.some((section) => 'icon' in section)).toBe(false);
  });
});
