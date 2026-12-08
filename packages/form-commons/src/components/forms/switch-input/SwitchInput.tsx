import * as React from 'react';
import { cn } from 'cn';
import {
  useController,
  type FieldPath,
  type FieldValues,
  type RegisterOptions,
} from 'react-hook-form';

import { useFieldIds, useRequiredFormContext } from '@/components/forms/FieldWiring.setup';
import { Label } from '@/components/ui/Label';
import { Switch } from '@/components/ui/Switch';

export interface SwitchInputProps<TFieldValues extends FieldValues = FieldValues> {
  name: FieldPath<TFieldValues>;
  /** Visible label, to the right of the switch. */
  label: React.ReactNode;
  description?: React.ReactNode | undefined;
  rules?: RegisterOptions<TFieldValues, FieldPath<TFieldValues>>;
  disabled?: boolean | undefined;
  id?: string | undefined;
  /** Merged onto the outer field (switch, label, description, error). */
  fieldClassName?: string | undefined;
  /** Merged onto the switch. */
  className?: string | undefined;
}

/** Boolean on/off switch bound to the surrounding `FormProvider` (role `switch`). */
function SwitchInput<TFieldValues extends FieldValues = FieldValues>({
  name,
  label,
  description,
  rules,
  disabled,
  id,
  fieldClassName,
  className,
}: SwitchInputProps<TFieldValues>) {
  const form = useRequiredFormContext<TFieldValues>();
  const {
    field: { ref: attachElement, ...field },
    fieldState,
  } = useController({
    name,
    control: form.control,
    ...(rules === undefined ? {} : { rules }),
  });
  const hasDescription = description !== undefined && description !== null;
  const errorMessage = fieldState.error?.message;
  const hasError = errorMessage !== undefined && errorMessage !== '';
  const { controlId, descriptionId, errorId, describedBy } = useFieldIds(id, {
    hasDescription,
    hasError,
  });

  return (
    <div
      data-slot="switch-field"
      data-invalid={hasError || undefined}
      className={cn('flex items-start gap-3', fieldClassName)}
    >
      <Switch
        id={controlId}
        name={field.name}
        ref={attachElement}
        checked={field.value === true}
        onCheckedChange={(checked) => field.onChange(checked)}
        onBlur={field.onBlur}
        disabled={disabled ?? field.disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        className={className}
      />
      <div className="grid gap-1">
        <Label htmlFor={controlId} className="leading-5">
          {label}
        </Label>
        {hasDescription && (
          <p
            id={descriptionId}
            data-slot="field-description"
            className="text-muted-foreground m-0 text-sm"
          >
            {description}
          </p>
        )}
        {hasError && (
          <p id={errorId} data-slot="field-error" className="text-destructive-strong m-0 text-sm">
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}

export { SwitchInput };
