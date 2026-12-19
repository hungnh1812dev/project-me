import type { DefinitionValidation } from '@features/content-types';
import { TEST_USER } from '@test/RenderApp.fixture';
import { copy, lastRequest, open, startNew } from '@test/SchemaBuilderPage.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('SchemaBuilderPage: canvas editing', () => {
  const addType = async (label: string, menuName = copy.fields.addField) => {
    await userEvent.click(screen.getByRole('button', { name: menuName }));
    await userEvent.click(await screen.findByRole('menuitem', { name: label }));
  };
  const closeDialog = async () => {
    await userEvent.click(await screen.findByRole('button', { name: copy.property.done }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };
  /** Adds a field; the popup it opens is closed again so the next control is reachable. */
  const pickType = async (label: string, menuName = copy.fields.addField) => {
    await addType(label, menuName);
    await closeDialog();
  };

  it('adds a field by the menu, opens its popup and edits it live', async () => {
    const { api } = await open(TEST_USER);
    await startNew();
    expect(screen.queryByRole('dialog')).toBeNull();
    await addType(copy.fieldGroups.textInput);
    expect(await screen.findByRole('dialog', { name: 'field1' })).toBeVisible();
    const name = screen.getByLabelText(copy.property.name);
    expect(name).toHaveValue('field1');
    await userEvent.clear(name);
    await userEvent.type(name, 'title');
    await userEvent.click(screen.getByRole('checkbox', { name: copy.property.required }));
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const row = screen.getByRole('button', { name: copy.row.select('title') });
    expect(row).toHaveTextContent(copy.row.markers.required);
    expect(row).toHaveFocus();
    await vi.waitFor(() =>
      expect(lastRequest(api).definition).toMatchObject({
        fields: [{ name: 'title', type: 'text', required: true }],
      }),
    );
  });

  it('opens the popup from the row name and from its Edit control, not from the other controls', async () => {
    await open(TEST_USER);
    await startNew();
    await pickType(copy.fieldGroups.textInput);
    await userEvent.click(screen.getByRole('button', { name: copy.row.moveDown('field1') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: copy.row.select('field1') }));
    expect(await screen.findByRole('dialog', { name: 'field1' })).toBeVisible();
    await closeDialog();
    await userEvent.click(screen.getByRole('button', { name: copy.row.edit('field1') }));
    expect(await screen.findByRole('dialog', { name: 'field1' })).toBeVisible();
  });

  it('sets a number type and enum options in the popup and sends them to the check', async () => {
    const { api } = await open(TEST_USER);
    await startNew();
    await addType(copy.fieldGroups.number);
    await userEvent.selectOptions(
      await screen.findByLabelText(copy.property.numberType),
      copy.fieldVariants.unsignedInteger,
    );
    await closeDialog();
    await addType(copy.fieldTypes.enumeration);
    await userEvent.click(await screen.findByRole('button', { name: copy.property.options.add }));
    await userEvent.type(screen.getByLabelText(copy.property.options.option(1)), 'draft');
    await closeDialog();
    await vi.waitFor(() =>
      expect(lastRequest(api).definition).toMatchObject({
        fields: [
          { type: 'integer', unsigned: true },
          { type: 'enumeration', options: ['draft'] },
        ],
      }),
    );
  });

  it('builds a 3-level component by keyboard-reachable controls and offers no 4th level', async () => {
    await open(TEST_USER);
    await startNew();
    const adderName = copy.fields.addFieldTo('field1');
    await pickType(copy.fieldTypes.component);
    for (let level = 2; level <= 3; level += 1) {
      await userEvent.click(screen.getAllByRole('button', { name: adderName })[0]!);
      await userEvent.click(
        await screen.findByRole('menuitem', { name: copy.fieldTypes.component }),
      );
      await closeDialog();
    }
    expect(screen.getAllByRole('button', { name: adderName })).toHaveLength(3);
    await userEvent.click(screen.getAllByRole('button', { name: adderName })[0]!);
    expect(await screen.findByRole('menuitem', { name: copy.fieldGroups.textInput })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: copy.fieldTypes.component })).toBeNull();
  });

  it('moves a field across levels and asks before deleting a component that holds fields', async () => {
    await open(TEST_USER);
    await startNew();
    await pickType(copy.fieldTypes.component);
    await pickType(copy.fieldGroups.textInput);
    await userEvent.click(screen.getByRole('button', { name: copy.row.moveTo('field2') }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: copy.row.moveToComponent('field1') }),
    );
    expect(
      within(screen.getByRole('list', { name: copy.fields.listLabel('field1') })).getByRole(
        'button',
        { name: copy.row.select('field2') },
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: copy.row.remove('field1') }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: copy.row.deleteDialog.confirm('field1') }),
    );
    expect(screen.queryByRole('button', { name: copy.row.select('field1') })).toBeNull();
    expect(screen.getByText(copy.fields.empty)).toBeVisible();
  });

  it('marks a row with an error and selects the field from the error list', async () => {
    await open(TEST_USER, () => ({
      status: 200,
      data: {
        valid: false,
        errors: [{ path: ['fields', 0, 'name'], rule: 'name-format', message: 'Use snake case' }],
      } satisfies DefinitionValidation,
    }));
    await startNew();
    await pickType(copy.fieldGroups.textInput);
    await pickType(copy.fieldGroups.textInput);
    const second = screen.getByRole('button', { name: copy.row.select('field2') });
    const marked = await screen.findByRole('button', { name: copy.row.select('field1') });
    await vi.waitFor(() => expect(marked).toHaveTextContent(copy.row.hasErrors));
    expect(second).not.toHaveTextContent(copy.row.hasErrors);
    await userEvent.click(
      await screen.findByRole('button', {
        name: copy.validation.selectError('name-format', 'fields[0].name'),
      }),
    );
    expect(await screen.findByRole('dialog', { name: 'field1' })).toBeVisible();
    expect(screen.getByLabelText(copy.property.name)).toHaveAccessibleDescription(
      expect.stringContaining('Use snake case'),
    );
  });
});
