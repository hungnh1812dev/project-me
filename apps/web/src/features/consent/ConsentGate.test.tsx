import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CONSENT_BANNER_ATTRIBUTE, ConsentGate, ConsentSettingsButton } from './ConsentGate';
import { CONSENT_STORAGE_KEY } from './useConsentChoice';

vi.mock('@next/third-parties/google', () => ({
  GoogleTagManager: ({ gtmId, nonce }: { gtmId: string; nonce?: string }) => (
    <div data-testid="gtm" data-gtm-id={gtmId} data-nonce={nonce} />
  ),
}));

const pathname = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

const TEXT = {
  message: 'We use analytics to see which pages are read.',
  accept: 'Accept analytics',
  reject: 'Reject analytics',
  settings: 'Analytics settings',
};
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function renderGate() {
  return render(
    <>
      <ConsentGate tagManagerId="GTM-TEST1234" nonce="n0nce" text={TEXT} />
      <footer>
        <ConsentSettingsButton label={TEXT.settings} />
      </footer>
    </>,
  );
}

function store(choice: string, ageDays = 1) {
  window.localStorage.setItem(
    CONSENT_STORAGE_KEY,
    JSON.stringify({
      choice,
      decidedAt: new Date(Date.now() - ageDays * MS_PER_DAY).toISOString(),
    }),
  );
}

describe('ConsentGate', () => {
  beforeEach(() => window.localStorage.clear());

  it('marks the banner region, and only while the banner is open', () => {
    const { container, unmount } = renderGate();
    expect(CONSENT_BANNER_ATTRIBUTE).toBe('data-consent-banner');
    expect(container.querySelector(`[${CONSENT_BANNER_ATTRIBUTE}]`)).toBe(
      screen.getByRole('region'),
    );
    unmount();
    store('denied');
    const closed = renderGate();
    expect(closed.container.querySelector(`[${CONSENT_BANNER_ATTRIBUTE}]`)).toBeNull();
  });

  it('renders no settings block in the page flow, only the banner and the tag', () => {
    store('denied');
    const { container } = render(
      <ConsentGate tagManagerId="GTM-TEST1234" nonce="n0nce" text={TEXT} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows no settings button before a choice', () => {
    renderGate();
    expect(screen.queryByRole('button', { name: TEXT.settings })).toBeNull();
  });

  it('shows no settings button on a /cv path, and one on /cvx', () => {
    store('denied');
    pathname.current = '/cv/abc';
    const { unmount } = renderGate();
    expect(screen.queryByRole('button', { name: TEXT.settings })).toBeNull();
    unmount();
    pathname.current = '/cvx';
    renderGate();
    expect(screen.getByRole('button', { name: TEXT.settings })).toBeTruthy();
    pathname.current = '/';
  });

  it('deletes _ga cookies again on mount with a stored denied choice, and not with granted', () => {
    const writes: string[] = [];
    vi.stubGlobal('location', { hostname: 'example.com', reload: vi.fn<() => void>() });
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_ga_ABC=2; theme=dark');
    vi.spyOn(document, 'cookie', 'set').mockImplementation((value) => {
      writes.push(value);
    });
    store('granted');
    const { unmount } = renderGate();
    expect(writes).toEqual([]);
    unmount();
    store('denied');
    renderGate();
    expect(new Set(writes.map((write) => write.split('=')[0]))).toEqual(new Set(['_ga_ABC']));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the banner and no tag with no stored choice', () => {
    renderGate();
    expect(screen.getByRole('region', { name: TEXT.message })).toBeInTheDocument();
    expect(screen.queryByTestId('gtm')).toBeNull();
  });

  it('renders the message as html and names the region by its text', () => {
    render(
      <ConsentGate
        tagManagerId="GTM-TEST1234"
        nonce={null}
        text={{ ...TEXT, message: '<p>We use <strong>analytics</strong>.</p>' }}
      />,
    );
    expect(screen.getByRole('region', { name: 'We use analytics.' })).toBeInTheDocument();
    expect(screen.getByText('analytics', { selector: 'strong' })).toBeVisible();
  });

  it('Accept stores granted and renders the tag with the nonce', async () => {
    renderGate();
    await userEvent.click(screen.getByRole('button', { name: TEXT.accept }));
    const tag = screen.getByTestId('gtm');
    expect(tag).toHaveAttribute('data-gtm-id', 'GTM-TEST1234');
    expect(tag).toHaveAttribute('data-nonce', 'n0nce');
    expect(JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY) ?? '{}')).toMatchObject({
      choice: 'granted',
    });
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('Reject stores denied and renders no tag', async () => {
    renderGate();
    await userEvent.click(screen.getByRole('button', { name: TEXT.reject }));
    expect(screen.queryByTestId('gtm')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY) ?? '{}')).toMatchObject({
      choice: 'denied',
    });
    expect(screen.getByRole('button', { name: TEXT.settings })).toBeInTheDocument();
  });

  it('renders the tag and the settings button for a stored granted choice', () => {
    store('granted');
    renderGate();
    expect(screen.getByTestId('gtm')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TEXT.settings })).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('shows only the settings button for a stored denied choice, and it reopens the banner', async () => {
    store('denied');
    renderGate();
    expect(screen.queryByTestId('gtm')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: TEXT.settings }));
    expect(screen.getByRole('region', { name: TEXT.message })).toBeInTheDocument();
  });

  it('shows the banner again for a 366-day-old choice', () => {
    store('granted', 366);
    renderGate();
    expect(screen.getByRole('region')).toBeInTheDocument();
    expect(screen.queryByTestId('gtm')).toBeNull();
  });

  it('shows the banner for a broken stored value', () => {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, '{broken');
    renderGate();
    expect(screen.getByRole('region')).toBeInTheDocument();
  });

  it('withdrawing after Accept deletes _ga cookies and reloads', async () => {
    store('granted');
    const reload = vi.fn<() => void>();
    vi.stubGlobal('location', { hostname: 'example.com', reload });
    const writes: string[] = [];
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_ga=1; _ga_ABC=2; theme=dark');
    vi.spyOn(document, 'cookie', 'set').mockImplementation((value) => {
      writes.push(value);
    });
    renderGate();
    await userEvent.click(screen.getByRole('button', { name: TEXT.settings }));
    await userEvent.click(screen.getByRole('button', { name: TEXT.reject }));
    expect(new Set(writes.map((write) => write.split('=')[0]))).toEqual(
      new Set(['_ga', '_ga_ABC']),
    );
    expect(reload).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('has Reject then Accept in DOM order, keyboard reachable, hidden in print, no focus taken', async () => {
    renderGate();
    const region = screen.getByRole('region');
    expect(region).toHaveClass('print:hidden');
    expect(region.contains(document.activeElement)).toBe(false);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([TEXT.reject, TEXT.accept]);
    await userEvent.tab();
    expect(buttons[0]).toHaveFocus();
    await userEvent.tab();
    expect(buttons[1]).toHaveFocus();
  });
});
