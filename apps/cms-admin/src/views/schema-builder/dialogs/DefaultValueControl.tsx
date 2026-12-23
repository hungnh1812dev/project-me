import { Field, NativeSelect } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import { FieldValueInput } from '@features/content';

import type { FieldKeyValue, OptionalFieldKey, SchemaField } from '../canvas/SchemaTree.reducer';

interface DefaultValueControlProps {
  field: SchemaField;
  error: string | undefined;
  onSetKey: (fieldId: string, key: 'name' | OptionalFieldKey, value: FieldKeyValue) => void;
}

/** The field's default value: a select for boolean and enumeration, the content value input for the other types. */
export function DefaultValueControl({ field, error, onSetKey }: DefaultValueControlProps) {
  const text = useScreenText('schemaBuilder').schemaBuilder.property;
  const noDefault = <option value="">{text.noDefault}</option>;
  if (field.type === 'boolean' || field.type === 'enumeration') {
    const isBoolean = field.type === 'boolean';
    const current =
      typeof field.default === 'string' || typeof field.default === 'boolean'
        ? String(field.default)
        : '';
    const choices = isBoolean
      ? [
          { value: 'true', label: text.defaultTrue },
          { value: 'false', label: text.defaultFalse },
        ]
      : (field.options ?? []).map((option) => ({ value: option, label: option }));
    if (current !== '' && !choices.some((choice) => choice.value === current)) {
      choices.push({ value: current, label: current });
    }
    const parse = (value: string) => (isBoolean ? value === 'true' : value);
    return (
      <Field label={text.defaultValue} error={error}>
        {(control) => (
          <NativeSelect
            {...control}
            value={current}
            onChange={(event) =>
              onSetKey(
                field.id,
                'default',
                event.target.value === '' ? undefined : parse(event.target.value),
              )
            }
          >
            {noDefault}
            {choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
    );
  }
  return (
    <div className="grid gap-1">
      <FieldValueInput
        key={`${field.id}-${field.type}`}
        node={{
          type: field.type,
          label: text.defaultValue,
          ...(field.options === undefined ? {} : { options: field.options }),
        }}
        value={field.default}
        onChange={(value) => onSetKey(field.id, 'default', value)}
      />
      {error === undefined ? null : (
        <p role="alert" className="m-0 text-sm text-destructive-strong">
          {error}
        </p>
      )}
    </div>
  );
}
