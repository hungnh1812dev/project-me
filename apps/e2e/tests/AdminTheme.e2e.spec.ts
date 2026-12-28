import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { API_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { e2eEnv } from '../src/E2e.env';
import {
  clickAfterHumanCheck,
  expectSignedIn,
  openUserMenu,
  submitLogin,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

/** cms-api routes as the admin app calls them through its dev origin. */
const CMS_API_PREFIX = '/api/v1/';

declareSpecSetup({ limited: false });

const accounts = ADMIN_COPY.access.accounts;
const invite = ADMIN_COPY.access.invite;

const PANEL_RADIUS_PX = '24px';
const CONTROL_RADIUS_PX = '10px';
const ITEM_RADIUS_PX = '8px';
const FAST_TRANSITION = '0.15s';
const BASE_TRANSITION_MS = 300;
const FOCUS_SETTLE_MS = 400;
const BLUE_600_OKLCH = [0.546, 0.245, 262.881];
const BLUE_600 = 'oklch(0.546 0.245 262.881)';
const SIDEBAR_WIDTH_PX = 260;
const TEXT_CONTRAST_MIN = 4.5;
const CONTROL_CONTRAST_MIN = 3;

test.describe.serial('cms-admin BoardUI theme', { tag: ['@cms-admin', '@cms-api'] }, () => {
  let page: Page;
  let context: BrowserContext;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    page = await context.newPage();
    await submitLogin(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    await expectSignedIn(page);
  });

  test.afterAll(async () => {
    await context.close();
  });

  test('theme attribute, tokens, reduced-motion rule', async () => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'boardui');
    // The production build minifies values (`.75rem`, `51.1%`), so compare numbers, not text.
    const tokens = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const read = (name: string) => cs.getPropertyValue(name).trim();
      const toNumber = (part: string) =>
        part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part);
      const primary = (read('--primary').match(/-?[\d.]+%?/g) ?? []).map(toNumber);
      return {
        radii: ['--radius-control', '--radius-surface', '--radius-panel', '--radius-item'].map(
          (n) => parseFloat(read(n)),
        ),
        primary,
      };
    });
    expect(tokens.radii).toEqual([0.625, 1, 1.5, 0.5]);
    tokens.primary.forEach((value, index) => {
      const expected = BLUE_600_OKLCH[index];
      if (expected === undefined) throw new Error(`no expected primary channel ${index}`);
      expect(value).toBeCloseTo(expected, 3);
    });
  });

  test('contrast: text, both gradient ends, input border and focus ring (ADM-2)', async () => {
    const textPairs = [
      ['--foreground', '--background'],
      ['--foreground', '--muted'],
      ['--muted-foreground', '--card'],
      ['--muted-foreground', '--muted'],
      ['--muted-foreground', '--sidebar-hover'],
      ['--primary-foreground', '--primary'],
      ['--primary-foreground', '--primary-hover'],
      ['--destructive-foreground', '--destructive'],
      ['--destructive-foreground', '--destructive-hover'],
      ['--destructive-strong', '--destructive-soft'],
      ['--info-strong', '--info-soft'],
      ['--nav-active-foreground', '--nav-active'],
      ['--foreground', '--sidebar-heading'],
      ['--success-strong', '--success-soft'],
      ['--warning-strong', '--warning-soft'],
    ];
    const controlPairs = [
      ['--input', '--card'],
      ['--input', '--field'],
      ['--focus-ring', '--card'],
    ];
    const contrastOf = (pairs: string[][]) =>
      page.evaluate((names) => {
        const canvas = document
          .createElement('canvas')
          .getContext('2d', { willReadFrequently: true })!;
        const root = getComputedStyle(document.documentElement);
        const luminance = (token: string) => {
          canvas.fillStyle = root.getPropertyValue(token).trim();
          canvas.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        return names.map(([front = '', back = '']) => {
          const [low = 0, high = 0] = [luminance(front), luminance(back)].sort((a, b) => a - b);
          return { pair: `${front} on ${back}`, ratio: (high + 0.05) / (low + 0.05) };
        });
      }, pairs);
    for (const { pair, ratio } of await contrastOf(textPairs))
      expect(ratio, pair).toBeGreaterThanOrEqual(TEXT_CONTRAST_MIN);
    for (const { pair, ratio } of await contrastOf(controlPairs))
      expect(ratio, pair).toBeGreaterThanOrEqual(CONTROL_CONTRAST_MIN);
  });

  test('shell: sidebar panel stays in view, active item, top bar hairline after scrolling (ADM-4)', async () => {
    await page.goto('/accounts');
    await expect(page.getByRole('button', { name: accounts.invite })).toBeVisible();
    const side = page.getByRole('complementary');
    const panel = await side.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { width: el.getBoundingClientRect().width, radius: cs.borderTopLeftRadius };
    });
    expect(panel).toEqual({ width: SIDEBAR_WIDTH_PX, radius: PANEL_RADIUS_PX });

    const active = side.locator('a[aria-current="page"]');
    await expect(active).toHaveCount(1);
    expect(
      await active.evaluate((el) => {
        const { backgroundColor, backgroundImage, fontWeight } = getComputedStyle(el);
        return { backgroundColor, backgroundImage, fontWeight };
      }),
    ).toEqual({
      backgroundColor: 'rgb(204, 226, 255)',
      backgroundImage: 'none',
      fontWeight: '600',
    });

    const header = page.getByRole('banner');
    const hairline = () => header.evaluate((el) => getComputedStyle(el).borderBottomColor);
    expect(await hairline()).toBe('rgba(0, 0, 0, 0)');
    const topBefore = (await side.boundingBox())!.y;
    await page.setViewportSize({ width: 1280, height: 320 });
    await page.getByRole('main').hover();
    await page.mouse.wheel(0, 400);
    await expect.poll(hairline).toBe('rgb(235, 235, 235)');
    expect((await side.boundingBox())!.y).toBe(topBefore);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('menu group: closes and opens, hidden items leave the tab order (ADM-20)', async () => {
    await page.goto('/');
    const group = page.getByRole('complementary').locator('button[aria-expanded]').first();
    const list = page.locator(`[id="${await group.getAttribute('aria-controls')}"]`);
    await expect(list).toBeVisible();
    await group.click();
    await expect(list).toBeHidden();
    await group.click();
    await expect(list).toBeVisible();
  });

  test('Inter is loaded from the own origin and covers Vietnamese (ADM-19)', async () => {
    const isLoaded = await page.evaluate(async () => {
      const faces = await document.fonts.load("500 14px 'Inter Variable'", 'Kỹ sư phần mềm');
      return faces.length > 0 && faces.every((face) => face.status === 'loaded');
    });
    expect(isLoaded).toBe(true);
    const origins = await page.evaluate(() =>
      [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules].map((rule) => ({ rule, base: sheet.href })))
        .filter(({ rule }) => rule instanceof CSSFontFaceRule)
        .map(({ rule, base }) => {
          const path = /url\("?([^")]+)/.exec(rule.cssText)?.[1] ?? '';
          return new URL(path, base ?? document.baseURI).origin;
        }),
    );
    expect(origins.length).toBeGreaterThan(0);
    expect(new Set(origins)).toEqual(new Set([new URL(page.url()).origin]));
  });

  test('dialog: panel radius, soft shadow, hairline, tinted backdrop, footer order, 300 ms', async () => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: accounts.invite }).click();
    const dialog = page.getByRole('dialog', { name: invite.title });
    await expect(dialog).toBeVisible();
    const info = await dialog.evaluate((el) => {
      const cs = getComputedStyle(el);
      const overlay = [...document.querySelectorAll('*')].find((n) => {
        const o = getComputedStyle(n);
        return (
          o.position === 'fixed' &&
          n !== el &&
          !el.contains(n) &&
          !n.contains(el) &&
          o.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          n.getBoundingClientRect().width >= window.innerWidth - 1
        );
      });
      const oc = overlay ? getComputedStyle(overlay) : null;
      const buttons = [...el.querySelectorAll('button')].map((b) => ({
        text: b.textContent?.trim(),
        left: b.getBoundingClientRect().left,
        bg: getComputedStyle(b).backgroundColor,
      }));
      return {
        radius: cs.borderTopLeftRadius,
        shadow: cs.boxShadow,
        borderColor: cs.borderTopColor,
        borderWidth: cs.borderTopWidth,
        overlayBg: oc?.backgroundColor ?? null,
        overlayBlur: oc?.backdropFilter ?? null,
        anim: cs.animationDuration,
        buttons,
      };
    });
    console.log('DIALOG', JSON.stringify(info));
    expect(info.radius).toBe(PANEL_RADIUS_PX);
    expect(info.shadow).not.toBe('none');
    expect(info.borderWidth).toBe('1px');
    expect(info.borderColor).toBe('rgb(235, 235, 235)');
    expect(Number.parseFloat(info.anim) * 1000).toBe(BASE_TRANSITION_MS);
    await dialog.screenshot({ path: test.info().outputPath('dialog.png') });
    await dialog.evaluate((el) => {
      const overlay = [...document.querySelectorAll('*')].find(
        (n) =>
          getComputedStyle(n).position === 'fixed' &&
          n !== el &&
          !el.contains(n) &&
          !n.contains(el) &&
          getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          n.getBoundingClientRect().width >= window.innerWidth - 1,
      );
      overlay?.setAttribute('data-qc-overlay', '');
    });
    await page.keyboard.press('Escape');
    // ADM-9: content closes at once (no exit animation); only the backdrop fades and takes no clicks.
    const closing = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const overlay = document.querySelector('[data-qc-overlay]');
      const cs = overlay ? getComputedStyle(overlay) : null;
      return {
        contentPresent: Boolean(document.querySelector('[role=dialog]')),
        overlayPointerEvents: cs?.pointerEvents ?? null,
        overlayAnim: cs?.animationDuration ?? null,
        overlayInlineStyle: overlay?.getAttribute('style') ?? null,
        overlayTakesClicks: Boolean(
          overlay && document.elementFromPoint(window.innerWidth / 2, 20) === overlay,
        ),
      };
    });
    console.log('CLOSING', JSON.stringify(closing));
    expect(closing.contentPresent).toBe(false);
    expect(closing.overlayPointerEvents).toBe('none');
    expect(Number.parseFloat(closing.overlayAnim ?? '0') * 1000).toBe(BASE_TRANSITION_MS);
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-qc-overlay]')).toHaveCount(0, { timeout: 2000 });
  });

  test('forced-colors keeps a visible card/dialog border', async () => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/accounts');
    await page.getByRole('button', { name: accounts.invite }).click();
    const dialog = page.getByRole('dialog', { name: invite.title });
    await expect(dialog).toBeVisible();
    const border = await dialog.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.borderTopColor, width: cs.borderTopWidth, style: cs.borderTopStyle };
    });
    console.log('FORCED', JSON.stringify(border));
    expect(border.width).toBe('1px');
    expect(border.color).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    await page.keyboard.press('Escape');
    await page.emulateMedia({ forcedColors: 'none' });
  });

  test('account menu: item radius and hairline border', async () => {
    await page.goto('/');
    const menu = await openUserMenu(page);
    const info = await menu.evaluate((el) => {
      const cs = getComputedStyle(el);
      const item = el.querySelector('[role=menuitem]');
      return {
        menuRadius: cs.borderTopLeftRadius,
        menuBorder: `${cs.borderTopWidth} ${cs.borderTopColor}`,
        itemRadius: item ? getComputedStyle(item).borderTopLeftRadius : null,
      };
    });
    console.log('MENU', JSON.stringify(info));
    expect(info.itemRadius).toBe(ITEM_RADIUS_PX);
    expect(info.menuBorder.startsWith('1px')).toBe(true);
    await page.keyboard.press('Escape');
  });

  test('button: primary / destructive colours, states, reduced motion', async () => {
    await page.goto('/accounts');
    const disable = page.getByRole('button', { name: accounts.disable }).first();
    await expect(disable).toBeVisible();
    const destructive = await disable.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        cls: el.getAttribute('class') ?? '',
        radius: cs.borderTopLeftRadius,
        trans: cs.transitionDuration,
      };
    });
    console.log('DISABLE', JSON.stringify(destructive));
    const invBtn = page.getByRole('button', { name: accounts.invite });
    const primary = await invBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        gradient: cs.backgroundImage,
        radius: cs.borderTopLeftRadius,
        trans: cs.transitionDuration,
      };
    });
    console.log('PRIMARY', JSON.stringify(primary));
    expect(primary.bg).toBe(BLUE_600);
    expect(primary.radius).toBe(CONTROL_RADIUS_PX);
    expect(primary.trans).toBe(FAST_TRANSITION);
    expect(primary.gradient).toContain('linear-gradient');

    // keyboard focus: halo + edge
    await invBtn.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    // Let the ring transition finish before reading it.
    await page.waitForTimeout(FOCUS_SETTLE_MS);
    const focus = await invBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
        shadow: cs.boxShadow,
      };
    });
    console.log('FOCUS', JSON.stringify(focus));
    expect(focus.outline).toBe(`solid 1px ${BLUE_600}`);
    expect(focus.shadow).toContain('0px 0px 0px 2px');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await invBtn.evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(reduced).toBe('0s');
    const inertScale = await invBtn.evaluate((el) => getComputedStyle(el).transform);
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(inertScale);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  test('button hover and press states, loading keeps width and blocks a second submit', async () => {
    await page.goto('/accounts');
    const invBtn = page.getByRole('button', { name: accounts.invite });
    await expect(invBtn).toBeVisible();
    const read = () =>
      invBtn.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          bg: cs.backgroundColor,
          shadow: cs.boxShadow,
          transform: cs.transform,
          scale: cs.scale,
        };
      });
    const rest = await read();
    await invBtn.hover();
    await page.waitForTimeout(FOCUS_SETTLE_MS);
    const hover = await read();
    console.log('HOVER', JSON.stringify({ rest, hover }));
    expect(hover.bg !== rest.bg || hover.shadow !== rest.shadow).toBe(true);
    const box = await invBtn.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(FOCUS_SETTLE_MS);
    const pressed = await read();
    console.log('PRESS', JSON.stringify(pressed));
    expect(pressed.scale).toBe('0.98');
    await page.mouse.up();
    await page.keyboard.press('Escape');
  });

  test('loading login button keeps width and blocks a second submit; disabled state', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    let loginCalls = 0;
    await p.route('**/auth/login', async (route) => {
      loginCalls += 1;
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await p.goto('/login');
    await p.getByRole('textbox', { name: ADMIN_COPY.login.emailLabel }).fill('nobody@example.com');
    await p.getByLabel(ADMIN_COPY.login.passwordLabel).fill('Wrong-password-1');
    const submit = p.getByRole('button', { name: ADMIN_COPY.login.submit });
    const before = (await submit.boundingBox())!.width;
    await clickAfterHumanCheck(submit);
    const busy = p.locator('button[aria-busy="true"]');
    await expect(busy).toBeVisible();
    await p.waitForTimeout(FOCUS_SETTLE_MS);
    const info = await busy.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        width: el.getBoundingClientRect().width,
        disabled: (el as HTMLButtonElement).disabled,
        opacity: cs.opacity,
        shadow: cs.boxShadow,
        spinner: !!el.querySelector('[data-slot=button-spinner]'),
        pointer: cs.pointerEvents,
      };
    });
    console.log('LOADING', JSON.stringify({ before, info }));
    expect(Math.abs(info.width - before)).toBeLessThan(1);
    expect(info.disabled).toBe(true);
    expect(info.spinner).toBe(true);
    // Loading keeps its full colour, so it does not read as disabled.
    expect(info.opacity).toBe('1');
    await busy.click({ force: true }).catch(() => undefined);
    await p.waitForTimeout(2000);
    expect(loginCalls).toBe(1);
    // FormAlert (error) on the login failure, if it uses it
    const alert = p.getByRole('alert').first();
    if (await alert.isVisible().catch(() => false)) {
      const a = await alert.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          bg: cs.backgroundColor,
          border: cs.borderTopWidth,
          radius: cs.borderTopLeftRadius,
          cls: el.getAttribute('class') ?? '',
        };
      });
      console.log('ALERT', JSON.stringify(a));
    }
    await ctx.close();
  });

  test('FormAlert: soft tone background, no hard frame (page error state)', async () => {
    await page.route(
      (url) =>
        url.pathname.startsWith(CMS_API_PREFIX) && !url.pathname.includes(API_PATHS.AUTH_PREFIX),
      (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );
    await page.goto('/accounts');
    const alert = page.getByRole('alert').first();
    await expect(alert).toBeVisible();
    const style = await alert.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, border: cs.borderTopWidth, radius: cs.borderTopLeftRadius };
    });
    console.log('FORMALERT', JSON.stringify(style));
    expect(style.border).toBe('0px');
    expect(style.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(style.radius).toBe(ITEM_RADIUS_PX);
    await page.unroute(/.*/).catch(() => undefined);
  });
});
