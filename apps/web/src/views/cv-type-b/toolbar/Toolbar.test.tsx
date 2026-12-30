import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import type { CvProfile } from '@/features/cv';

import { Toolbar, TOOLBAR_SWITCHES, type ViewOptions } from './Toolbar';

const TEXT = CV_COMMON_TEXT_MOCK.cvCommonText.text;
const START: ViewOptions = {
  isPhotoShown: true,
  headerStyle: 'light',
  isBlackAndWhite: false,
  isFeaturedProjectFirst: false,
};
const PROFILE = {
  avatar: { url: 'https://res.cloudinary.com/x/a.jpg', alt: null },
} as CvProfile;

const renderBar = (
  props: Partial<Parameters<typeof Toolbar>[0]> = {},
  onChange = vi.fn<(options: ViewOptions) => void>(),
) => {
  const view = render(
    <Toolbar
      text={TEXT}
      profile={PROFILE}
      hasFeaturedProject
      options={START}
      onChange={onChange}
      {...props}
    />,
  );
  return { ...view, onChange };
};

const buttonNames = () => screen.getAllByRole('button').map((button) => button.textContent);

describe('CvBToolbar', () => {
  it('lists Photo, Dark header, Black and white, Featured project first, then Print last as the one primary', () => {
    renderBar();
    expect(buttonNames()).toEqual([
      TEXT.showAvatar,
      TEXT.headerStyle,
      TEXT.printColor,
      TEXT.featuredProjectFirst,
      TEXT.print,
    ]);
    const primary = screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('data-variant') === 'primary');
    expect(primary).toHaveLength(1);
    expect(primary[0]).toHaveTextContent(TEXT.print ?? '');
  });

  it('is hidden in print and gives every control a decorative icon', () => {
    const { container } = renderBar();
    expect(container.firstElementChild).toHaveClass('print:hidden');
    for (const button of screen.getAllByRole('button')) {
      expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('shows the pressed state of each switch with aria-pressed, never with words', () => {
    renderBar({ options: { ...START, headerStyle: 'dark' } });
    expect(screen.getByRole('button', { name: TEXT.showAvatar ?? '' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: TEXT.headerStyle ?? '' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: TEXT.printColor ?? '' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('reports the toggled options on a press', async () => {
    const { onChange } = renderBar();
    await userEvent.click(screen.getByRole('button', { name: TEXT.showAvatar ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, isPhotoShown: false });
    await userEvent.click(screen.getByRole('button', { name: TEXT.headerStyle ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, headerStyle: 'dark' });
    await userEvent.click(screen.getByRole('button', { name: TEXT.printColor ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, isBlackAndWhite: true });
    await userEvent.click(screen.getByRole('button', { name: TEXT.featuredProjectFirst ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, isFeaturedProjectFirst: true });
  });

  it('toggles back from the pressed state', () => {
    const [photo, header, blackAndWhite, order] = TOOLBAR_SWITCHES;
    const pressed: ViewOptions = {
      isPhotoShown: true,
      headerStyle: 'dark',
      isBlackAndWhite: true,
      isFeaturedProjectFirst: true,
    };
    expect(photo?.toggle(pressed).isPhotoShown).toBe(false);
    expect(header?.toggle(pressed).headerStyle).toBe('light');
    expect(blackAndWhite?.toggle(pressed).isBlackAndWhite).toBe(false);
    expect(order?.toggle(pressed).isFeaturedProjectFirst).toBe(false);
  });

  it('leaves the Photo switch out without a safe profile photo', () => {
    const { rerender, onChange } = renderBar({ profile: null });
    expect(buttonNames()).toEqual([
      TEXT.headerStyle,
      TEXT.printColor,
      TEXT.featuredProjectFirst,
      TEXT.print,
    ]);
    rerender(
      <Toolbar
        text={TEXT}
        profile={{ avatar: { url: 'javascript:alert(1)', alt: null } } as CvProfile}
        hasFeaturedProject
        options={START}
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole('button', { name: TEXT.showAvatar ?? '' })).not.toBeInTheDocument();
  });

  it('leaves the order switch out without a featured project', () => {
    renderBar({ hasFeaturedProject: false });
    expect(buttonNames()).not.toContain(TEXT.featuredProjectFirst);
  });

  it('leaves out each control whose label is blank', () => {
    renderBar({ text: { ...TEXT, headerStyle: '  ', print: null } });
    expect(buttonNames()).toEqual([TEXT.showAvatar, TEXT.printColor, TEXT.featuredProjectFirst]);
  });

  it('renders no bar when no control remains', () => {
    const { container } = renderBar({
      text: {
        ...TEXT,
        showAvatar: null,
        headerStyle: null,
        printColor: null,
        featuredProjectFirst: null,
        print: null,
      },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders no bar without the labels', () => {
    const { container } = renderBar({ text: null });
    expect(container).toBeEmptyDOMElement();
  });
});
