import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import type { Profile } from '@/features/cv';

import { CvBToolbar, TOOLBAR_SWITCHES, type CvBViewOptions } from './CvBToolbar';

const TEXT = PAGE_CV_MOCK.cvCommonText;
const START: CvBViewOptions = { isPhotoShown: true, headerStyle: 'light', isBlackAndWhite: false };
const PROFILE = {
  avatar: { url: 'https://res.cloudinary.com/x/a.jpg', alt: null },
} as Profile;

const renderBar = (
  props: Partial<Parameters<typeof CvBToolbar>[0]> = {},
  onChange = vi.fn<(options: CvBViewOptions) => void>(),
) => {
  const view = render(
    <CvBToolbar text={TEXT} profile={PROFILE} options={START} onChange={onChange} {...props} />,
  );
  return { ...view, onChange };
};

const buttonNames = () => screen.getAllByRole('button').map((button) => button.textContent);

describe('CvBToolbar', () => {
  it('lists Photo, Dark header, Black and white, then Print last as the one primary', () => {
    renderBar();
    expect(buttonNames()).toEqual([TEXT.photo, TEXT.darkHeader, TEXT.blackAndWhite, TEXT.print]);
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
    renderBar({ options: { isPhotoShown: true, headerStyle: 'dark', isBlackAndWhite: false } });
    expect(screen.getByRole('button', { name: TEXT.photo ?? '' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: TEXT.darkHeader ?? '' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: TEXT.blackAndWhite ?? '' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('reports the toggled options on a press', async () => {
    const { onChange } = renderBar();
    await userEvent.click(screen.getByRole('button', { name: TEXT.photo ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, isPhotoShown: false });
    await userEvent.click(screen.getByRole('button', { name: TEXT.darkHeader ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, headerStyle: 'dark' });
    await userEvent.click(screen.getByRole('button', { name: TEXT.blackAndWhite ?? '' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...START, isBlackAndWhite: true });
  });

  it('toggles back from the pressed state', () => {
    const [photo, header, blackAndWhite] = TOOLBAR_SWITCHES;
    const pressed: CvBViewOptions = {
      isPhotoShown: true,
      headerStyle: 'dark',
      isBlackAndWhite: true,
    };
    expect(photo?.toggle(pressed).isPhotoShown).toBe(false);
    expect(header?.toggle(pressed).headerStyle).toBe('light');
    expect(blackAndWhite?.toggle(pressed).isBlackAndWhite).toBe(false);
  });

  it('leaves the Photo switch out without a safe profile photo', () => {
    const { rerender, onChange } = renderBar({ profile: null });
    expect(buttonNames()).toEqual([TEXT.darkHeader, TEXT.blackAndWhite, TEXT.print]);
    rerender(
      <CvBToolbar
        text={TEXT}
        profile={{ avatar: { url: 'javascript:alert(1)', alt: null } } as Profile}
        options={START}
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole('button', { name: TEXT.photo ?? '' })).not.toBeInTheDocument();
  });

  it('leaves out each control whose label is blank', () => {
    renderBar({ text: { ...TEXT, darkHeader: '  ', print: null } });
    expect(buttonNames()).toEqual([TEXT.photo, TEXT.blackAndWhite]);
  });

  it('renders no bar when no control remains', () => {
    const { container } = renderBar({
      text: { ...TEXT, photo: null, darkHeader: null, blackAndWhite: null, print: null },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders no bar without the labels', () => {
    const { container } = renderBar({ text: null });
    expect(container).toBeEmptyDOMElement();
  });
});
