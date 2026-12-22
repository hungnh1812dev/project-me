import { APP_ROUTES } from '@config/App.routes';
import { NAV_SECTION_IDS } from '@config/NavSections.constants';
import { describe, expect, it } from 'vitest';

import { APP_NAV, VIEWS } from './Views.registry';

describe('view nav items', () => {
  it('only name sections that exist in NAV_SECTIONS', () => {
    const unknownSections = APP_NAV.items
      .map((item) => item.section as string)
      .filter((section) => !NAV_SECTION_IDS.has(section));

    expect(unknownSections).toEqual([]);
  });

  it('ask for read permission, so a page the caller cannot read has no item', () => {
    expect(APP_NAV.items.length).toBeGreaterThan(0);
    expect(APP_NAV.items.filter((item) => item.action !== 'read')).toEqual([]);
  });
});

describe('view text screens', () => {
  it('preloads the content text on the schema builder, whose popup shows field value inputs', () => {
    const schemaBuilder = VIEWS.find((view) => view.textScreens?.includes('schemaBuilder'));

    expect(schemaBuilder?.textScreens).toContain('content');
  });

  it('loads the same screen text for the content list as for the content edit page', () => {
    const textOf = (path: string) => VIEWS.find((view) => view.path === path)?.textScreens;

    expect(textOf(APP_ROUTES.CONTENT_LIST)).toEqual(textOf(APP_ROUTES.CONTENT_EDIT));
  });
});
