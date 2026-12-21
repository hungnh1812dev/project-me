import { TOAST_TOP_VARIABLE } from '@abyss/form-commons';
import { render } from '@testing-library/react';

import { DocumentPanelHeader } from './DocumentPanelHeader';

describe('DocumentPanelHeader', () => {
  it('pushes the toasts below the header while mounted and restores them on unmount', () => {
    const { unmount } = render(<DocumentPanelHeader title="Article" />);
    const read = () => document.documentElement.style.getPropertyValue(TOAST_TOP_VARIABLE);
    expect(read()).toContain('calc(');
    const header = document.querySelector('h1')?.parentElement?.parentElement as HTMLElement;
    header.getBoundingClientRect = () => ({ bottom: 140 }) as DOMRect;
    window.dispatchEvent(new Event('scroll'));
    expect(read()).toContain('140px');
    unmount();
    expect(document.documentElement.style.getPropertyValue(TOAST_TOP_VARIABLE)).toBe('');
  });
});
