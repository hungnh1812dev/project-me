import { SelectInput } from '@abyss/form-commons';
import { get, useFormContext, useWatch } from 'react-hook-form';

import type { FieldRenderProps } from './Field.registry';

/**
 * Choices are the field's options. A stored value no longer listed stays as an
 * extra "not allowed" choice until another value is picked (CE-2). A required field
 * shows the empty choice only until a value is picked.
 */
export function EnumerationField({
  name,
  label,
  options = [],
  isRequired = false,
  copy,
}: FieldRenderProps) {
  const { formState } = useFormContext();
  const stored: unknown = get(formState.defaultValues, name);
  const current: unknown = useWatch({ name });
  const isStaleValue =
    typeof stored === 'string' && stored !== '' && !options.includes(stored) && current === stored;
  const canBeEmpty = !isRequired || typeof current !== 'string' || current === '';
  const choices = options.map((option) => ({ value: option, label: option }));
  if (isStaleValue) {
    choices.push({ value: stored, label: copy.enumeration.notAllowed(stored) });
  }
  return (
    <SelectInput
      name={name}
      label={label}
      options={choices}
      placeholder={canBeEmpty ? copy.enumeration.emptyChoice : undefined}
    />
  );
}
