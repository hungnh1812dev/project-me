import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { APP_ICON_PATHS } from './App.routes';

const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');

describe('index.html app icon links', () => {
  it.each(Object.values(APP_ICON_PATHS))('links %s once', (path) => {
    expect(indexHtml.split(`href="${path}"`)).toHaveLength(2);
  });

  it('has no empty data icon', () => {
    expect(indexHtml).not.toContain('data:,');
  });
});
