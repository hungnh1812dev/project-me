import { TOAST_TOP_VARIABLE } from '@abyss/form-commons';
import { render } from '@testing-library/react';

import { DocumentPanelHeader } from './DocumentPanelHeader';

describe('DocumentPanelHeader', () => {
  it('pushes the toasts below the header while mounted and restores them on unmount', () => {
    const { unmount } = render(<DocumentPanelHeader title="Article" />);
    expect(document.documentElement.style.getPropertyValue(TOAST_TOP_VARIABLE)).toContain(
      'var(--top-bar-height)',
    );
    unmount();
    expect(document.documentElement.style.getPropertyValue(TOAST_TOP_VARIABLE)).toBe('');
  });
});
