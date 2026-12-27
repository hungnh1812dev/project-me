import { EN_TEXT } from '@config/locales/en';
import { createTestServices, renderInApp } from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DestructiveSaveDialog } from './DestructiveSaveDialog';

const copy = EN_TEXT.schemaBuilder.export.save.destructive;
const CHANGES = [
  { target: 'cv_page.title', description: 'drop column cv_page.title', kind: 'drop-column' },
  { target: 'old_note', description: 'drop table old_note', kind: 'drop-table' },
];

function show(props: Partial<Parameters<typeof DestructiveSaveDialog>[0]> = {}) {
  const onChoose = vi.fn<(action: string) => void>();
  const onCancel = vi.fn<() => void>();
  renderInApp(
    createTestServices().services,
    <DestructiveSaveDialog
      text={{ ...copy, hints: [copy.hintApply, copy.hintSchemaOnly] }}
      changes={CHANGES}
      schemaOnlyAllowed
      isSaving={false}
      onChoose={onChoose}
      onCancel={onCancel}
      onCloseAutoFocus={() => undefined}
      {...props}
    />,
  );
  return { onChoose, onCancel };
}

describe('DestructiveSaveDialog', () => {
  it('names the dialog and lists the changes, the warning and both hints', async () => {
    show();
    const dialog = await screen.findByRole('dialog', { name: copy.title });
    expect(dialog).toHaveAccessibleDescription(copy.intro);
    for (const change of CHANGES) expect(screen.getByText(change.description)).toBeVisible();
    for (const text of [copy.warning, copy.hintApply, copy.hintSchemaOnly]) {
      expect(screen.getByText(text)).toBeVisible();
    }
  });

  it('orders Cancel, Delete from schema only, Delete now, with Cancel focused first', async () => {
    show();
    await screen.findByRole('dialog');
    const labels = screen.getAllByRole('button').map((button) => button.textContent);
    expect(labels.slice(-3)).toEqual([copy.cancel, copy.schemaOnly, copy.apply]);
    expect(screen.getByRole('button', { name: copy.cancel })).toHaveFocus();
    expect(screen.getByRole('button', { name: copy.apply })).toHaveAttribute(
      'data-variant',
      'destructive',
    );
  });

  it('reports the chosen action', async () => {
    const { onChoose } = show();
    await userEvent.click(await screen.findByRole('button', { name: copy.schemaOnly }));
    await userEvent.click(screen.getByRole('button', { name: copy.apply }));
    expect(onChoose.mock.calls).toEqual([['schema-only'], ['apply']]);
  });

  it('disables "Delete from schema only" and ties the reason to it when not allowed', async () => {
    const { onChoose } = show({ schemaOnlyAllowed: false });
    const button = await screen.findByRole('button', { name: copy.schemaOnly });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(copy.schemaOnlyBlocked);
    expect(screen.getByRole('button', { name: copy.apply })).toBeEnabled();
    await userEvent.click(button);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('shows no blocked reason when keeping is allowed', async () => {
    show();
    await screen.findByRole('dialog');
    expect(screen.queryByText(copy.schemaOnlyBlocked)).not.toBeInTheDocument();
  });

  it('cancels on Escape while idle', async () => {
    const { onCancel } = show();
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('holds every control and ignores Escape while saving', async () => {
    const { onCancel, onChoose } = show({ isSaving: true });
    await screen.findByRole('dialog');
    expect(screen.getByRole('button', { name: copy.cancel })).toBeDisabled();
    expect(screen.getByRole('button', { name: copy.schemaOnly })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.getByRole('button', { name: copy.apply })).toHaveAttribute('aria-busy', 'true');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: copy.apply }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(onChoose).not.toHaveBeenCalled();
  });
});
