import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { jumpToSection } from '@/lib/page/PageScroll';

import type { MenuGroupView } from '../PageProjectPersonal.graphql';
import { currentAnchorOf, SectionMenu } from './SectionMenu';

vi.mock('@/lib/page/PageScroll', () => ({ jumpToSection: vi.fn<(anchor: string) => void>() }));

const GROUPS: MenuGroupView[] = [
  {
    heading: 'Product',
    entries: [
      { anchor: 'overview', label: 'Overview' },
      { anchor: 'how-it-works', label: 'How it works' },
    ],
  },
  { heading: null, entries: [{ anchor: 'built-with', label: 'Built with' }] },
];

const SCROLL_MARGIN_PX = 100;
const WINDOW_HEIGHT_PX = 800;
const PAGE_HEIGHT_PX = 3000;

function mountSections(tops: Record<string, number>) {
  for (const [anchor, top] of Object.entries(tops)) {
    const element = document.createElement('section');
    element.id = anchor;
    element.style.scrollMarginTop = `${SCROLL_MARGIN_PX}px`;
    element.getBoundingClientRect = () => ({ top }) as DOMRect;
    document.body.append(element);
  }
}

function setScroll(scrollY: number) {
  Object.defineProperty(window, 'scrollY', { value: scrollY, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: WINDOW_HEIGHT_PX, configurable: true });
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    value: PAGE_HEIGHT_PX,
    configurable: true,
  });
}

beforeEach(() => {
  document.body.replaceChildren();
  setScroll(0);
  vi.stubGlobal(
    'matchMedia',
    vi.fn<typeof window.matchMedia>(
      (query) =>
        ({
          matches: false,
          media: query,
          addEventListener: vi.fn<() => void>(),
          removeEventListener: vi.fn<() => void>(),
        }) as unknown as MediaQueryList,
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('currentAnchorOf (AM-14)', () => {
  const anchors = ['overview', 'how-it-works', 'built-with'];

  it('is the last section whose top reached the space under the header', () => {
    mountSections({ overview: -400, 'how-it-works': 90, 'built-with': 600 });
    expect(currentAnchorOf(anchors)).toBe('how-it-works');
  });

  it('is the first section before any has reached it', () => {
    mountSections({ overview: 300, 'how-it-works': 700, 'built-with': 1100 });
    expect(currentAnchorOf(anchors)).toBe('overview');
  });

  it('is the last section at the end of the page even when it is short', () => {
    mountSections({ overview: -2000, 'how-it-works': -300, 'built-with': 650 });
    setScroll(PAGE_HEIGHT_PX - WINDOW_HEIGHT_PX);
    expect(currentAnchorOf(anchors)).toBe('built-with');
  });

  it('marks a short section before the last one on the way down', () => {
    const anchorsWithShort = ['overview', 'short-one', 'closing'];
    mountSections({ overview: -1800, 'short-one': 640, closing: 790 });
    setScroll(PAGE_HEIGHT_PX - WINDOW_HEIGHT_PX - 100);
    expect(currentAnchorOf(anchorsWithShort)).toBe('short-one');
  });

  it('is null without entries', () => {
    expect(currentAnchorOf([])).toBeNull();
  });
});

describe('SectionMenu (AM-14)', () => {
  it('lists each section as a plain #anchor link under its heading, in order', () => {
    render(<SectionMenu label="On this page" groups={GROUPS} />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#overview',
      '#how-it-works',
      '#built-with',
    ]);
    expect(screen.getByText('Product')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'On this page' })).toBeInTheDocument();
  });

  it('marks only the section being read with aria-current="location" and follows the scroll', () => {
    mountSections({ overview: -400, 'how-it-works': 90, 'built-with': 600 });
    render(<SectionMenu label="On this page" groups={GROUPS} />);
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute(
      'aria-current',
      'location',
    );
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('marks the last section at the end of the page', async () => {
    mountSections({ overview: -2000, 'how-it-works': -300, 'built-with': 650 });
    setScroll(PAGE_HEIGHT_PX - WINDOW_HEIGHT_PX);
    render(<SectionMenu label="On this page" groups={GROUPS} />);
    await act(() => {
      window.dispatchEvent(new Event('scroll'));
      return Promise.resolve();
    });
    await vi.waitFor(() =>
      expect(screen.getByRole('link', { name: 'Built with' })).toHaveAttribute(
        'aria-current',
        'location',
      ),
    );
  });

  it('names the current section in the bar, opens the list on a click and closes it on a choice', async () => {
    const user = userEvent.setup();
    mountSections({ overview: 10, 'how-it-works': 500, 'built-with': 900 });
    const { container } = render(<SectionMenu label="On this page" groups={GROUPS} />);
    const details = container.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText('On this page', { selector: 'span' })).toBeInTheDocument();
    await user.click(screen.getByText('Overview', { selector: 'summary *' }));
    expect(details).toHaveAttribute('open');
    await user.click(screen.getByRole('link', { name: 'How it works' }));
    expect(details).not.toHaveAttribute('open');
  });

  it('sends a section link through the page scroll owner instead of the native jump', async () => {
    const user = userEvent.setup();
    mountSections({ overview: 10, 'how-it-works': 500, 'built-with': 900 });
    render(<SectionMenu label="On this page" groups={GROUPS} />);
    await user.click(screen.getByRole('link', { name: 'How it works' }));
    expect(jumpToSection).toHaveBeenCalledWith('how-it-works');
  });

  it('is empty without entries', () => {
    const { container } = render(<SectionMenu label="On this page" groups={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
