import { render, screen, waitFor } from '@testing-library/react';

import { RichtextView } from '.';

describe('RichtextView', () => {
  it('renders allowed formatting read-only', async () => {
    render(<RichtextView label="Note" html="<p>Hello <strong>there</strong></p>" />);
    const strong = await screen.findByText('there');
    expect(strong.tagName).toBe('STRONG');
    expect(screen.getByRole('document', { name: 'Note' })).toHaveAttribute(
      'contenteditable',
      'false',
    );
  });

  it('drops script and event handlers instead of running them', async () => {
    const { container } = render(
      <RichtextView
        label="Note"
        html={'<p onclick="x()">Hi</p><script>window.hacked=1</script>'}
      />,
    );
    await screen.findByText('Hi');
    await waitFor(() => expect(container.querySelector('script')).toBeNull());
    expect(container.querySelector('[onclick]')).toBeNull();
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
  });

  it('shows new html when the prop changes', async () => {
    const { rerender } = render(<RichtextView label="Note" html="<p>First</p>" />);
    await screen.findByText('First');
    rerender(<RichtextView label="Note" html="<p>Second</p>" />);
    expect(await screen.findByText('Second')).toBeInTheDocument();
  });
});
