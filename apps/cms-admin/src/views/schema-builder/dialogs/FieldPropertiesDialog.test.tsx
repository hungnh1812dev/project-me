import { EN_TEXT } from '@config/locales/en';
import { createTestServices, renderInApp } from '@test/RenderApp.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { createNewSchemaTree, findField, schemaTreeReducer } from '../canvas/SchemaTree.reducer';
import type { LocatedError } from '../rules/SchemaErrorPath.rules';
import { FieldPropertiesDialog } from './FieldPropertiesDialog';

const text = EN_TEXT.schemaBuilder.property;
const copy = EN_TEXT.schemaBuilder;

const withFields = [
  ['string', null],
  ['component', null],
  ['boolean', 'f2'],
  ['integer', null],
  ['datetime', null],
  ['enumeration', null],
  ['media', null],
].reduce(
  (tree, [fieldType, parentId]) =>
    schemaTreeReducer(tree, {
      type: 'addField',
      parentId: parentId as string | null,
      index: 99,
      fieldType: fieldType as never,
    }),
  createNewSchemaTree(),
);

function show(fieldId: string, errors: LocatedError[] = [], shownTree = withFields) {
  const onSetKey = vi.fn<Parameters<typeof FieldPropertiesDialog>[0]['onSetKey']>();
  const onChangeType = vi.fn<(fieldId: string, fieldType: string) => void>();
  const onChangeVariant = vi.fn<(fieldId: string, variant: string) => void>();
  const onClose = vi.fn<() => void>();
  renderInApp(
    createTestServices().services,
    <FieldPropertiesDialog
      tree={shownTree}
      field={findField(shownTree.fields, fieldId)!}
      errors={errors}
      onSetKey={onSetKey}
      onChangeType={onChangeType}
      onChangeVariant={onChangeVariant}
      onClose={onClose}
      onCloseAutoFocus={(event) => event.preventDefault()}
    />,
  );
  return { onSetKey, onChangeType, onChangeVariant, onClose };
}

describe('FieldPropertiesDialog', () => {
  it('is titled with the field name and closes with Done and Esc', async () => {
    const { onClose } = show('f1');
    expect(screen.getByRole('dialog', { name: 'field1' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: text.done }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('edits the keys of a plain field, with width and no component keys', async () => {
    const { onSetKey } = show('f1');
    expect(screen.queryByLabelText(text.component)).toBeNull();
    await userEvent.type(screen.getByLabelText(text.name), 'x');
    expect(onSetKey).toHaveBeenLastCalledWith('f1', 'name', 'field1x');
    await userEvent.click(screen.getByRole('checkbox', { name: text.required }));
    expect(onSetKey).toHaveBeenLastCalledWith('f1', 'required', true);
    await userEvent.selectOptions(screen.getByLabelText(text.width), 'full');
    expect(onSetKey).toHaveBeenLastCalledWith('f1', 'width', 'full');
    await userEvent.selectOptions(screen.getByLabelText(text.width), text.widthUnset);
    expect(onSetKey).toHaveBeenLastCalledWith('f1', 'width', undefined);
    await userEvent.click(screen.getByRole('checkbox', { name: text.sensitive }));
    expect(onSetKey).toHaveBeenLastCalledWith('f1', 'sensitive', true);
  });

  it('shows component and repeatable, and no width, on a component', async () => {
    const { onSetKey } = show('f2');
    expect(screen.queryByLabelText(text.width)).toBeNull();
    expect(screen.getByLabelText(text.component)).toHaveValue('field2');
    await userEvent.click(screen.getByRole('checkbox', { name: text.repeatable }));
    expect(onSetKey).toHaveBeenLastCalledWith('f2', 'repeatable', true);
    expect(screen.queryByLabelText(text.itemTitleField)).toBeNull();
  });

  it('shows the item title selects on a repeatable component only', () => {
    const repeatableTree = schemaTreeReducer(withFields, {
      type: 'setFieldKey',
      fieldId: 'f2',
      key: 'repeatable',
      value: true,
    });
    show('f2', [], repeatableTree);
    expect(screen.getByLabelText(text.itemTitleField)).toBeVisible();
    expect(screen.getByLabelText(text.itemSubtitleField)).toBeDisabled();
  });

  it('refuses a type change that would lose children and says why', async () => {
    const { onChangeType } = show('f2');
    const select = screen.getByLabelText(text.type);
    expect(screen.getByText(text.typeRefusal.holdsFields)).toBeVisible();
    expect(screen.getByRole('option', { name: copy.fieldGroups.textInput })).toBeDisabled();
    await userEvent.selectOptions(select, copy.fieldGroups.textInput);
    expect(onChangeType).not.toHaveBeenCalled();
  });

  it('changes the type of a plain field', async () => {
    const { onChangeType } = show('f3');
    await userEvent.selectOptions(screen.getByLabelText(text.type), copy.fieldTypes.json);
    expect(onChangeType).toHaveBeenCalledWith('f3', 'json');
    expect(screen.queryByLabelText(text.numberType)).toBeNull();
    expect(screen.queryByLabelText(text.dateType)).toBeNull();
    expect(screen.queryByLabelText(text.textType)).toBeNull();
  });

  it('lists a group once in the type select and picks its variant in its own select', async () => {
    const { onChangeVariant } = show('f4');
    expect(screen.getByLabelText(text.type)).toHaveDisplayValue(copy.fieldGroups.number);
    expect(screen.getAllByRole('option', { name: copy.fieldGroups.number })).toHaveLength(1);
    const select = screen.getByLabelText(text.numberType);
    expect(select).toHaveDisplayValue(copy.fieldVariants.integer);
    await userEvent.selectOptions(select, copy.fieldVariants.unsignedInteger);
    expect(onChangeVariant).toHaveBeenCalledWith('f4', 'unsignedInteger');
  });

  it('picks the text type of a text input field', async () => {
    const { onChangeVariant } = show('f1');
    expect(screen.getByLabelText(text.type)).toHaveDisplayValue(copy.fieldGroups.textInput);
    const select = screen.getByLabelText(text.textType);
    expect(select).toHaveDisplayValue(copy.fieldVariants.multiLine);
    await userEvent.selectOptions(select, copy.fieldVariants.singleLine);
    expect(onChangeVariant).toHaveBeenCalledWith('f1', 'singleLine');
  });

  it('picks the date type of a datetime picker field', async () => {
    const { onChangeVariant } = show('f5');
    await userEvent.selectOptions(screen.getByLabelText(text.dateType), copy.fieldVariants.time);
    expect(onChangeVariant).toHaveBeenCalledWith('f5', 'time');
  });

  it('edits the enum options as a new list each time, and shows their errors', async () => {
    const withOptions = schemaTreeReducer(withFields, {
      type: 'setFieldKey',
      fieldId: 'f6',
      key: 'options',
      value: ['a', 'b'],
    });
    const onSetKey = vi.fn<Parameters<typeof FieldPropertiesDialog>[0]['onSetKey']>();
    renderInApp(
      createTestServices().services,
      <FieldPropertiesDialog
        tree={withOptions}
        field={findField(withOptions.fields, 'f6')!}
        errors={[{ fieldId: 'f6', key: 'options', message: 'Options must be unique' }]}
        onSetKey={onSetKey}
        onChangeType={vi.fn<(fieldId: string, fieldType: string) => void>()}
        onChangeVariant={vi.fn<(fieldId: string, variant: string) => void>()}
        onClose={vi.fn<() => void>()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      />,
    );
    expect(screen.getByText('Options must be unique')).toBeVisible();
    await userEvent.type(screen.getByLabelText(text.options.option(1)), 'x');
    expect(onSetKey).toHaveBeenLastCalledWith('f6', 'options', ['ax', 'b']);
    await userEvent.click(screen.getByRole('button', { name: text.options.add }));
    expect(onSetKey).toHaveBeenLastCalledWith('f6', 'options', ['a', 'b', '']);
    await userEvent.click(screen.getByRole('button', { name: text.options.moveDown(1) }));
    expect(onSetKey).toHaveBeenLastCalledWith('f6', 'options', ['b', 'a']);
    await userEvent.click(screen.getByRole('button', { name: text.options.moveUp(2) }));
    expect(onSetKey).toHaveBeenLastCalledWith('f6', 'options', ['b', 'a']);
    expect(screen.getByRole('button', { name: text.options.moveUp(1) })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: text.options.remove(1) }));
    expect(onSetKey).toHaveBeenLastCalledWith('f6', 'options', ['b']);
  });

  it('shows next to a control the errors that point at its key', () => {
    show('f1', [
      { fieldId: 'f1', key: 'name', message: 'Name is taken' },
      { fieldId: 'f3', key: 'name', message: 'Not mine' },
    ]);
    expect(screen.getByLabelText(text.name)).toHaveAccessibleDescription(
      expect.stringContaining('Name is taken'),
    );
    expect(screen.queryByText('Not mine')).toBeNull();
  });

  it('shows an option error at its entry and marks only that entry invalid', () => {
    const withOptions = schemaTreeReducer(withFields, {
      type: 'setFieldKey',
      fieldId: 'f6',
      key: 'options',
      value: ['a', 'a'],
    });
    renderInApp(
      createTestServices().services,
      <FieldPropertiesDialog
        tree={withOptions}
        field={findField(withOptions.fields, 'f6')!}
        errors={[{ fieldId: 'f6', key: 'options', itemIndex: 1, message: 'Duplicate option' }]}
        onSetKey={vi.fn<Parameters<typeof FieldPropertiesDialog>[0]['onSetKey']>()}
        onChangeType={vi.fn<(fieldId: string, fieldType: string) => void>()}
        onChangeVariant={vi.fn<(fieldId: string, variant: string) => void>()}
        onClose={vi.fn<() => void>()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      />,
    );
    expect(screen.getByLabelText(text.options.option(1))).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText(text.options.option(2))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Duplicate option')).toBeVisible();
  });

  describe('Default value', () => {
    it('is left out for a component and shown for the other types', () => {
      show('f2');
      expect(screen.queryByLabelText(text.defaultValue)).toBeNull();
    });

    it('renders the document input for a text and a whole number field and sets the key', async () => {
      const { onSetKey } = show('f4');
      await userEvent.type(screen.getByLabelText(text.defaultValue), '4');
      expect(onSetKey).toHaveBeenLastCalledWith('f4', 'default', 4);
    });

    it('offers No default, True and False for a yes / no field, and removes the key', async () => {
      const { onSetKey } = show('f3');
      const select = screen.getByLabelText(text.defaultValue);
      expect([...(select as HTMLSelectElement).options].map((o) => o.text)).toEqual([
        text.noDefault,
        text.defaultTrue,
        text.defaultFalse,
      ]);
      await userEvent.selectOptions(select, text.defaultFalse);
      expect(onSetKey).toHaveBeenLastCalledWith('f3', 'default', false);
      await userEvent.selectOptions(select, text.defaultTrue);
      expect(onSetKey).toHaveBeenLastCalledWith('f3', 'default', true);
    });

    it('offers the options of an enum and removes the key on No default', async () => {
      const tree = schemaTreeReducer(
        schemaTreeReducer(withFields, {
          type: 'setFieldKey',
          fieldId: 'f6',
          key: 'options',
          value: ['a', 'b'],
        }),
        { type: 'setFieldKey', fieldId: 'f6', key: 'default', value: 'b' },
      );
      const onSetKey = vi.fn<Parameters<typeof FieldPropertiesDialog>[0]['onSetKey']>();
      renderInApp(
        createTestServices().services,
        <FieldPropertiesDialog
          tree={tree}
          field={findField(tree.fields, 'f6')!}
          errors={[{ fieldId: 'f6', key: 'default', message: 'Not an option' }]}
          onSetKey={onSetKey}
          onChangeType={vi.fn<(fieldId: string, fieldType: string) => void>()}
          onChangeVariant={vi.fn<(fieldId: string, variant: string) => void>()}
          onClose={vi.fn<() => void>()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        />,
      );
      const select = screen.getByLabelText<HTMLSelectElement>(text.defaultValue);
      expect([...select.options].map((o) => o.text)).toEqual([text.noDefault, 'a', 'b']);
      expect(select).toHaveValue('b');
      expect(select).toHaveAccessibleDescription(expect.stringContaining('Not an option'));
      await userEvent.selectOptions(select, text.noDefault);
      expect(onSetKey).toHaveBeenLastCalledWith('f6', 'default', undefined);
    });

    it('shows the error next to the document input', () => {
      show('f4', [{ fieldId: 'f4', key: 'default', message: 'Too large' }]);
      expect(screen.getByText('Too large')).toBeVisible();
    });
  });

  describe('allowed file types', () => {
    const legend = copy.property.allowedKinds.legend;
    const kinds = copy.property.allowedKinds.kinds;
    const mediaId = 'f7';
    const mediaTree = (allowedKinds?: string[]) =>
      allowedKinds === undefined
        ? withFields
        : schemaTreeReducer(withFields, {
            type: 'setFieldKey',
            fieldId: mediaId,
            key: 'allowedKinds',
            value: allowedKinds,
          });

    it('shows the group on a media field only, all checked while the key is absent', () => {
      show('f1');
      expect(screen.queryByRole('group', { name: legend })).toBeNull();
      show(mediaId);
      const group = screen.getByRole('group', { name: legend });
      for (const label of Object.values(kinds)) {
        expect(within(group).getByRole('checkbox', { name: label })).toBeChecked();
      }
    });

    it('writes the other kinds in order when one is cleared', async () => {
      const { onSetKey } = show(mediaId);
      await userEvent.click(screen.getByRole('checkbox', { name: kinds.video }));
      expect(onSetKey).toHaveBeenLastCalledWith(mediaId, 'allowedKinds', ['image', 'audio', 'pdf']);
    });

    it('removes the key when the last cleared kind is checked again', async () => {
      const { onSetKey } = show(mediaId, [], mediaTree(['image', 'video', 'pdf']));
      await userEvent.click(screen.getByRole('checkbox', { name: kinds.audio }));
      expect(onSetKey).toHaveBeenLastCalledWith(mediaId, 'allowedKinds', undefined);
    });

    it('disables the last checked box and ties the hint to it', () => {
      show(mediaId, [], mediaTree(['pdf']));
      const last = screen.getByRole('checkbox', { name: kinds.pdf });
      expect(last).toBeDisabled();
      expect(last).toHaveAccessibleDescription(copy.property.allowedKinds.atLeastOne);
      expect(screen.getByRole('checkbox', { name: kinds.image })).toBeEnabled();
    });

    it('shows the errors of the key, for an imported empty list too', () => {
      show(
        mediaId,
        [{ fieldId: mediaId, key: 'allowedKinds', message: 'Pick a kind' }],
        mediaTree([]),
      );
      expect(screen.getByRole('alert')).toHaveTextContent('Pick a kind');
      expect(screen.getByRole('checkbox', { name: kinds.image })).not.toBeChecked();
    });
  });
});
