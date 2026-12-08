import type { FieldValues } from 'react-hook-form';

import { TextAreaInput, type TextAreaInputProps } from '@/components/forms/text-area-input';
import { CodeTextarea } from '@/components/ui/CodeTextarea';

export interface JsonInputProps<
  TFieldValues extends FieldValues = FieldValues,
> extends TextAreaInputProps<TFieldValues> {
  /** Ignored: the editor grows with its content between the JSON height tokens; size it with `className`. */
  rows?: number | undefined;
  /** Error shown when the text is not valid JSON. */
  invalidMessage: string;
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

/**
 * JSON editor (a `CodeTextarea`: dark, monospace, line numbers). The form value is the raw text; blank
 * means "no value". Invalid JSON is reported on blur / submit.
 */
function JsonInput<TFieldValues extends FieldValues = FieldValues>({
  invalidMessage,
  rules,
  rows: _ignoredRows,
  ...props
}: JsonInputProps<TFieldValues>) {
  return (
    <TextAreaInput<TFieldValues>
      {...props}
      spellCheck={false}
      autoComplete="off"
      textareaComponent={CodeTextarea}
      rules={{
        ...rules,
        validate: (value, formValues) => {
          if (typeof value === 'string' && !isValidJsonText(value)) {
            return invalidMessage;
          }
          const extra = rules?.validate;
          return typeof extra === 'function' ? extra(value, formValues) : true;
        },
      }}
    />
  );
}

export { JsonInput };
