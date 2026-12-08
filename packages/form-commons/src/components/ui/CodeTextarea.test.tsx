import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';

import { CodeTextarea } from './CodeTextarea';

function gutter(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('[data-slot="code-textarea-numbers"]')!;
}

describe('CodeTextarea', () => {
  it('shows one number per text line from the initial value', () => {
    const { container } = render(
      <CodeTextarea aria-label="Json" defaultValue={'{\n  "a": 1\n}'} />,
    );
    expect(gutter(container).children).toHaveLength(3);
    expect(gutter(container)).toHaveTextContent('123');
  });

  it('follows the text while typing', async () => {
    const { container } = render(<CodeTextarea aria-label="Json" />);
    expect(gutter(container).children).toHaveLength(1);
    await userEvent.type(screen.getByLabelText('Json'), 'a{Enter}b{Enter}c{Enter}');
    expect(gutter(container).children).toHaveLength(4);
  });

  it('hides the gutter from assistive tech and keeps it out of the textarea value', () => {
    const { container } = render(<CodeTextarea aria-label="Json" defaultValue={'a\nb'} />);
    expect(container.querySelector('[data-slot="code-textarea-gutter"]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(screen.getByLabelText('Json')).toHaveValue('a\nb');
  });

  it('turns wrapping off and calls the caller handlers', () => {
    const onChange = vi.fn<() => void>();
    render(<CodeTextarea aria-label="Json" onChange={onChange} />);
    const textarea = screen.getByLabelText('Json');
    expect(textarea).toHaveAttribute('wrap', 'off');
    fireEvent.change(textarea, { target: { value: 'x' } });
    expect(onChange).toHaveBeenCalled();
  });

  it('keeps the gutter scrolled with the textarea', () => {
    const { container } = render(<CodeTextarea aria-label="Json" defaultValue={'a\nb\nc'} />);
    const textarea = screen.getByLabelText('Json');
    textarea.scrollTop = 24;
    fireEvent.scroll(textarea);
    expect(gutter(container).scrollTop).toBe(textarea.scrollTop);
  });

  it('passes a ref to the textarea', () => {
    const ref = { current: null as HTMLTextAreaElement | null };
    render(<CodeTextarea aria-label="Json" ref={ref} />);
    expect(ref.current).toBe(screen.getByLabelText('Json'));
  });

  it('resyncs the numbers when the value is set without an event (form reset)', () => {
    const { container } = render(<CodeTextarea aria-label="Json" defaultValue="a" />);
    const textarea = screen.getByLabelText<HTMLTextAreaElement>('Json');
    expect(gutter(container).children).toHaveLength(1);
    act(() => {
      textarea.value = 'a\nb\nc\nd';
    });
    expect(gutter(container).children).toHaveLength(4);
    act(() => {
      textarea.value = '';
    });
    expect(gutter(container).children).toHaveLength(1);
  });

  it('resyncs inside a react-hook-form reset', async () => {
    function Harness() {
      const form = useForm({ defaultValues: { j: 'a' } });
      return (
        <>
          <CodeTextarea aria-label="Json" {...form.register('j')} />
          <button type="button" onClick={() => form.reset({ j: '1\n2\n3' })}>
            Reset
          </button>
        </>
      );
    }
    const { container } = render(<Harness />);
    expect(gutter(container).children).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(gutter(container).children).toHaveLength(3);
  });

  it('merges className onto the frame and replaces its default of the same kind', () => {
    const { container } = render(<CodeTextarea aria-label="Json" className="min-h-40 w-40" />);
    const frame = container.querySelector<HTMLElement>('[data-slot="code-textarea"]')!;
    expect(frame).toHaveClass('min-h-40', 'w-40', 'overflow-hidden');
    expect(frame).not.toHaveClass('min-h-(--json-input-min-height)', 'w-full');
    expect(screen.getByLabelText('Json')).not.toHaveClass('w-40');
  });

  describe('height', () => {
    const frameOf = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('[data-slot="code-textarea"]')!;

    it('carries the default min and max token classes and no resize handle', () => {
      const { container } = render(<CodeTextarea aria-label="Json" />);
      expect(frameOf(container)).toHaveClass(
        'min-h-(--json-input-min-height)',
        'max-h-(--json-input-max-height)',
      );
      expect(screen.getByLabelText('Json')).not.toHaveClass('resize-y');
      expect(screen.getByLabelText('Json')).toHaveClass('field-sizing-content', 'resize-none');
    });

    it('lets a caller max-height class replace the default max', () => {
      const { container } = render(<CodeTextarea aria-label="Json" className="max-h-96" />);
      expect(frameOf(container)).toHaveClass('max-h-96');
      expect(frameOf(container)).not.toHaveClass('max-h-(--json-input-max-height)');
    });

    it('measures the content when field-sizing is not supported', async () => {
      const supports = vi.spyOn(CSS, 'supports').mockReturnValue(false);
      const scrollHeight = vi
        .spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get')
        .mockReturnValue(150);
      render(<CodeTextarea aria-label="Json" defaultValue={'a\nb'} />);
      expect(screen.getByLabelText('Json').style.height).toBe('150px');
      scrollHeight.mockReturnValue(220);
      await userEvent.type(screen.getByLabelText('Json'), '{Enter}c');
      expect(screen.getByLabelText('Json').style.height).toBe('220px');
      scrollHeight.mockRestore();
      supports.mockRestore();
    });

    it('does not measure when field-sizing is supported', () => {
      const supports = vi.spyOn(CSS, 'supports').mockReturnValue(true);
      render(<CodeTextarea aria-label="Json" defaultValue={'a\nb'} />);
      expect(screen.getByLabelText('Json').style.height).toBe('');
      supports.mockRestore();
    });
  });
});
