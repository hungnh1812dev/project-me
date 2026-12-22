import { appendFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Browser code coverage for the spec-to-source map (scripts/e2e-coverage). Active only when
 * E2E_COVERAGE_DIR is set: every page a test opens records the scripts it ran, and each test
 * appends one line to <dir>/<spec>.browser.jsonl. Pages closed before the test ends are not
 * recorded.
 */
export function declareBrowserCoverage(): void {
  const dir = process.env.E2E_COVERAGE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });

  const started = new WeakSet<Page>();
  const start = (page: Page): void => {
    if (started.has(page)) return;
    started.add(page);
    page.coverage.startJSCoverage({ resetOnNavigation: false }).catch(() => undefined);
  };
  // A spec that keeps one page across its tests opens a context of its own (browser.newContext
  // in beforeAll); its pages are recorded too, and restarted after each test.
  const ownContexts = new Set<BrowserContext>();
  const wrapped = new WeakSet<Browser>();
  test.beforeAll(({ browser }) => {
    if (wrapped.has(browser)) return;
    wrapped.add(browser);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (...args) => {
      const created = await newContext(...args);
      ownContexts.add(created);
      created.on('page', start);
      created.on('close', () => ownContexts.delete(created));
      return created;
    };
  });
  test.beforeEach(({ context }) => {
    context.pages().forEach(start);
    context.on('page', start);
  });

  test.afterEach(async ({ context }, testInfo) => {
    // Per script: the start offsets of the functions that ran (a module's top level is the
    // offset 0 function, so an imported module shows up as used).
    const scripts: { url: string; starts: number[] }[] = [];
    const pages = new Set([context, ...ownContexts].flatMap((owner) => owner.pages()));
    for (const page of pages) {
      try {
        const entries = await page.coverage.stopJSCoverage();
        if (!page.isClosed() && ownContexts.has(page.context())) {
          page.coverage.startJSCoverage({ resetOnNavigation: false }).catch(() => undefined);
        }
        for (const entry of entries) {
          const starts = new Set<number>();
          for (const fn of entry.functions) {
            const first = fn.ranges[0];
            if (first && fn.ranges.some((range) => range.count > 0)) starts.add(first.startOffset);
          }
          if (starts.size > 0)
            scripts.push({ url: entry.url, starts: [...starts].sort((a, b) => a - b) });
        }
      } catch {
        // The page was closed while the test ran; nothing to stop.
      }
    }
    const line = JSON.stringify({ test: testInfo.title, scripts });
    appendFileSync(join(dir, `${basename(testInfo.file)}.browser.jsonl`), `${line}\n`);
  });
}
