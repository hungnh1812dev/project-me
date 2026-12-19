import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SITE_ICON_PATHS } from '@/components/SiteIcon';
import { SITE_CONTROL_TEXT } from '@/config/fallback/LastResort.constants';

import { ThemeButton } from './ThemeButton';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'site-light');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
});

afterEach(() => vi.unstubAllGlobals());

const iconPath = (container: HTMLElement) => container.querySelector('path')?.getAttribute('d');

describe('ThemeButton', () => {
  it('is named and not pressed in the light theme, with the moon icon', () => {
    const { container } = render(<ThemeButton />);
    const button = screen.getByRole('button', { name: SITE_CONTROL_TEXT.darkTheme });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(iconPath(container)).toBe(SITE_ICON_PATHS.moon);
  });

  it('is pressed in the dark theme, with the sun icon', () => {
    document.documentElement.setAttribute('data-theme', 'site-dark');
    const { container } = render(<ThemeButton />);
    expect(screen.getByRole('button', { name: SITE_CONTROL_TEXT.darkTheme })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(iconPath(container)).toBe(SITE_ICON_PATHS.sun);
  });

  it('toggles the theme on a click', async () => {
    const { container } = render(<ThemeButton />);
    const button = screen.getByRole('button', { name: SITE_CONTROL_TEXT.darkTheme });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('site-dark');
    expect(iconPath(container)).toBe(SITE_ICON_PATHS.sun);
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });
});
