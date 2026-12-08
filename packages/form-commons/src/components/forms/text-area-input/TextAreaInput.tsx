import * as React from 'react';
import { type FieldPath, type FieldValues, type RegisterOptions } from 'react-hook-form';

import { Field } from '@/components/forms/field';
import { useRegisteredField, type NativeFieldProps } from '@/components/forms/FieldWiring.setup';
import { Textarea } from '@/components/ui/Textarea';

export interface TextAreaInputProps<
  TFieldValues extends FieldValues = FieldValues,
> extends NativeFieldProps<'textarea'> {
  name: FieldPath<TFieldValues>;
  label: React.ReactNode;
  description?: React.ReactNode | undefined;
  rules?: RegisterOptions<TFieldValues, FieldPath<TFieldValues>>;
  /** Marker + aria-required; implied by `rules.required`. Never native `required`. */
  required?: boolean | undefined;
  id?: string | undefined;
  fieldClassName?: string | undefined;
  /** Replaces the plain `Textarea` (e.g. `CodeTextarea`); it takes the `Textarea` props. */
  textareaComponent?: React.ComponentType<React.ComponentProps<'textarea'>> | undefined;
}

/** Multi-line text bound to the surrounding react-hook-form `FormProvider`. */
function TextAreaInput<TFieldValues extends FieldValues = FieldValues>({
  name,
  label,
  description,
  rules,
  required,
  id,
  fieldClassName,
  textareaComponent: TextareaComponent = Textarea,
  onChange,
  onBlur,
  ...textareaProps
}: TextAreaInputProps<TFieldValues>) {
  const { registration, error, isRequired } = useRegisteredField<TFieldValues>(
    name,
    rules,
    required,
  );

  return (
    <Field
      label={label}
      description={description}
      error={error?.message}
      required={isRequired}
      className={fieldClassName}
      id={id}
    >
      {(control) => (
        <TextareaComponent
          {...textareaProps}
          {...control}
          name={registration.name}
          ref={registration.ref}
          disabled={registration.disabled ?? textareaProps.disabled}
          onChange={(event) => {
            void registration.onChange(event);
            onChange?.(event);
          }}
          onBlur={(event) => {
            void registration.onBlur(event);
            onBlur?.(event);
          }}
        />
      )}
    </Field>
  );
}

export { TextAreaInput };
