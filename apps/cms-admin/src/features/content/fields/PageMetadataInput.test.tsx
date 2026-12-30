import { EN_TEXT } from '@config/locales/en';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form';

import { adapterFor } from './Field.registry';

const copy = EN_TEXT.content;
const text = copy.pageMetadata;
const adapter = adapterFor('metadata');

interface HarnessProps {
  stored?: unknown;
  onForm?: (form: UseFormReturn<{ metadata: unknown }>) => void;
  isReadOnly?: boolean;
}

function Harness({ stored = null, onForm, isReadOnly = false }: HarnessProps) {
  const form = useForm({ defaultValues: { metadata: adapter.toForm(stored) } });
  onForm?.(form);
  return (
    <FormProvider {...form}>
      <form>
        <fieldset disabled={isReadOnly}>
          {adapter.render({ name: 'metadata', label: 'Page metadata', copy })}
        </fieldset>
        <button type="button" onClick={() => void form.trigger()}>
          check
        </button>
      </form>
    </FormProvider>
  );
}

describe('PageMetadataInput', () => {
  it('is closed while the field holds no value and opens by its button', async () => {
    render(<Harness />);
    const toggle = screen.getByRole('button', { name: 'Page metadata' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText(text.title)).not.toBeVisible();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText(text.title)).toBeVisible();
  });

  it.each([
    ['only the share image address', { image: { url: '/media/a.png' } }],
    ['only the share title', { openGraph: { title: 'Share' } }],
    ['only the hide from search switch', { noindex: true }],
    ['only a canonical', { canonical: '/about' }],
  ])('opens when %s is stored', (_case, stored) => {
    render(<Harness stored={stored} />);
    expect(screen.getByRole('button', { name: 'Page metadata' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('is open and shows the stored values', () => {
    render(
      <Harness
        stored={{
          title: 'Hello',
          image: { url: '/media/a.png', alt: 'Alt' },
          openGraph: { title: 'Share' },
          noindex: true,
        }}
      />,
    );
    expect(screen.getByLabelText(text.title)).toHaveValue('Hello');
    expect(screen.getByLabelText(text.shareTitle)).toHaveValue('Share');
    expect(screen.getByLabelText(text.imageUrl)).toHaveValue('/media/a.png');
    expect(screen.getByLabelText(text.imageAlt)).toHaveValue('Alt');
    expect(screen.getByRole('switch', { name: text.hideFromSearch })).toBeChecked();
  });

  it('shows the count against the cap and the default hint under each text input', async () => {
    render(<Harness stored={{ title: 'Hello' }} />);
    expect(screen.getByText(text.titleHint, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(`5 / 70 ${text.charactersUnit}`)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(text.title), '!');
    expect(screen.getByText(`6 / 70 ${text.charactersUnit}`)).toBeInTheDocument();
  });

  it('shows the input error on blur for a title over its cap', async () => {
    render(<Harness stored={{ title: 'x' }} />);
    const title = screen.getByLabelText(text.title);
    await userEvent.clear(title);
    await userEvent.click(title);
    await userEvent.paste('a'.repeat(71));
    await userEvent.tab();
    expect(await screen.findByText(text.problems.tooLong(70))).toBeInTheDocument();
    expect(title).toHaveAttribute('aria-invalid', 'true');
  });

  it('refuses a line break in a description, a javascript image address and a full canonical URL', async () => {
    render(<Harness stored={{ title: 'x' }} />);
    await userEvent.type(screen.getByLabelText(text.description), 'one{enter}two');
    await userEvent.type(screen.getByLabelText(text.imageUrl), 'javascript:alert(1)');
    await userEvent.type(screen.getByLabelText(text.canonical), 'https://example.com/a');
    await userEvent.click(screen.getByRole('button', { name: 'check' }));
    expect(await screen.findByText(text.problems.lineBreak)).toBeInTheDocument();
    expect(screen.getByText(text.problems.notImageAddress)).toBeInTheDocument();
    expect(screen.getByText(text.problems.notSitePath)).toBeInTheDocument();
  });

  it('accepts a site path canonical and an https image address', async () => {
    render(<Harness stored={{ title: 'x' }} />);
    await userEvent.type(screen.getByLabelText(text.imageUrl), 'https://cdn.example.com/a.png');
    await userEvent.type(screen.getByLabelText(text.canonical), '/about-me');
    await userEvent.click(screen.getByRole('button', { name: 'check' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByLabelText(text.canonical)).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(text.imageUrl)).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the refusal of the API on the group, opens it, and clears it on the next edit', async () => {
    let form: UseFormReturn<{ metadata: unknown }> | undefined;
    render(<Harness onForm={(value) => (form = value)} />);
    const toggle = screen.getByRole('button', { name: 'Page metadata' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    act(() =>
      form?.setError('metadata', { type: 'server', message: copy.pageMetadata.refusedByServer }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(text.refusedByServer);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.type(screen.getByLabelText(text.title), 'a');
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('keeps every input disabled for a reader who cannot update', () => {
    render(<Harness stored={{ title: 'Hello' }} isReadOnly />);
    expect(screen.getByLabelText(text.title)).toBeDisabled();
    expect(screen.getByRole('switch', { name: text.hideFromSearch })).toBeDisabled();
  });
});

describe('metadata adapter', () => {
  it('is editable and sends null for an emptied value', () => {
    expect(adapter.editable).toBe(true);
    expect(adapter.toApi(adapter.toForm(null))).toBeNull();
    expect(adapter.toApi(adapter.toForm({ noindex: true }))).toEqual({ noindex: true });
  });
});
