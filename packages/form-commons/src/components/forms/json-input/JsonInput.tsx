import {
  useFormContext,
  useWatch,
  type FieldPath,
  type FieldValues,
  type RegisterOptions,
} from 'react-hook-form';

import { Field } from '@/components/forms/field';
import { useRegisteredField } from '@/components/forms/FieldWiring.setup';
import { TextAreaInput, type TextAreaInputProps } from '@/components/forms/text-area-input';
import { CodeTextarea } from '@/components/ui/CodeTextarea';
import { JsonCodeEditor } from '@/components/ui/JsonCodeEditor';

export interface JsonInputProps<
  TFieldValues extends FieldValues = FieldValues,
> extends TextAreaInputProps<TFieldValues> {
  /** Ignored: the editor grows with its content between the JSON height tokens; size it with `className`. */
  rows?: number | undefined;
  /** Error shown when the text is not valid JSON. */
  invalidMessage: string;
  /** `'text'` (default): a `CodeTextarea`. `'code'`: a `JsonCodeEditor` (CodeMirror, loaded on demand). */
  editor?: 'text' | 'code' | undefined;
}

/** Whether `text` parses as JSON. Blank text counts as "no value". */
export function isValidJsonText(text: string): boolean {
  if (text.trim() === '') return true;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

type JsonRules<TFieldValues extends FieldValues> = RegisterOptions<
  TFieldValues,
  FieldPath<TFieldValues>
>;

function withJsonValidation<TFieldValues extends FieldValues>(
  rules: JsonRules<TFieldValues> | undefined,
  invalidMessage: string,
): JsonRules<TFieldValues> {
  return {
    ...rules,
    validate: (value, formValues) => {
      if (typeof value === 'string' && !isValidJsonText(value)) {
        return invalidMessage;
      }
      const extra = rules?.validate;
      return typeof extra === 'function' ? extra(value, formValues) : true;
    },
  };
}

/** The `'code'` editor wired to the form: value from the form, change and blur reported back. */
function JsonCodeField<TFieldValues extends FieldValues>({
  name,
  label,
  description,
  rules,
  required,
  id,
  className,
  fieldClassName,
  placeholder,
  disabled,
  autoFocus,
}: Pick<
  TextAreaInputProps<TFieldValues>,
  | 'name'
  | 'label'
  | 'description'
  | 'rules'
  | 'required'
  | 'id'
  | 'className'
  | 'fieldClassName'
  | 'placeholder'
  | 'disabled'
  | 'autoFocus'
>) {
  const { registration, error, isRequired } = useRegisteredField<TFieldValues>(
    name,
    rules,
    required,
  );
  const form = useFormContext<TFieldValues>();
  const value = useWatch({ name }) as unknown;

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
        <JsonCodeEditor
          {...control}
          aria-label={typeof label === 'string' ? label : undefined}
          value={typeof value === 'string' ? value : ''}
          placeholder={typeof placeholder === 'string' ? placeholder : undefined}
          disabled={registration.disabled ?? disabled}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opt-in prop; the editor loads lazily so focus is moved after mount
          autoFocus={autoFocus}
          className={className}
          onChange={(text) =>
            void registration.onChange({
              target: { name: registration.name, value: text },
              type: 'change',
            })
          }
          onBlur={() =>
            void registration.onBlur({
              target: { name: registration.name, value: form.getValues(name) },
              type: 'blur',
            })
          }
        />
      )}
    </Field>
  );
}

/**
 * JSON editor. `editor="text"` (default) is a `CodeTextarea`: dark, monospace, line numbers;
 * `editor="code"` is a `JsonCodeEditor`. The form value is the raw text either way; blank
 * means "no value". Invalid JSON is reported on blur / submit.
 */
function JsonInput<TFieldValues extends FieldValues = FieldValues>({
  invalidMessage,
  rules,
  rows: _ignoredRows,
  editor = 'text',
  ...props
}: JsonInputProps<TFieldValues>) {
  const jsonRules = withJsonValidation<TFieldValues>(rules, invalidMessage);
  if (editor === 'code') {
    return (
      <JsonCodeField<TFieldValues>
        name={props.name}
        label={props.label}
        description={props.description}
        rules={jsonRules}
        required={props.required}
        id={props.id}
        className={props.className}
        fieldClassName={props.fieldClassName}
        placeholder={props.placeholder}
        disabled={props.disabled}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- opt-in prop; forwarded to the field that was asked to focus
        autoFocus={props.autoFocus}
      />
    );
  }
  return (
    <TextAreaInput<TFieldValues>
      {...props}
      spellCheck={false}
      autoComplete="off"
      textareaComponent={CodeTextarea}
      rules={jsonRules}
    />
  );
}

export { JsonInput };
