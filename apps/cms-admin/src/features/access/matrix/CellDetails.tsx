import { useId } from 'react';
import { CONTROL_FOCUS_RING_ONLY_CLASSES, Textarea } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';

import type { ContentType } from '../../content-types';
import { FieldPicker } from './FieldPicker';
import type { PermissionMatrixProps } from './PermissionMatrix';
import {
  actionsFor,
  cellKey,
  fieldListKindOf,
  masksSensitiveFields,
  setConditionsText,
  setFieldList,
} from './PermissionMatrix.rules';

/**
 * Field access and conditions of one content subject's granted actions.
 * Conditions stay collapsed ("Advanced") unless set or rejected.
 */
export function CellDetails({
  state,
  onChange,
  editable,
  errors,
  invalidConditions,
  roleSlug,
  subject,
  subjectLabel,
  contentType,
}: PermissionMatrixProps & {
  subject: string;
  subjectLabel: string;
  contentType: ContentType | undefined;
}) {
  const copy = useScreenText('access').access;
  const granted = actionsFor(subject, roleSlug).filter(
    (action) => state[subject]?.[action] !== undefined,
  );
  const contentFields = (contentType?.fields ?? []).filter((field) => !field.system);

  if (granted.length === 0) {
    return <p className="m-0 text-sm text-muted-foreground">{copy.matrix.detailsEmpty}</p>;
  }

  return (
    <fieldset
      aria-label={copy.matrix.detailsLabel(subjectLabel)}
      className="m-0 grid min-w-0 gap-6 border-0 p-0 md:grid-cols-2"
    >
      {granted.map((action) => {
        const ref = { subject, action };
        const cell = state[subject]?.[action];
        const first = cell?.rows[0];
        if (cell === undefined || first === undefined) return null;
        const actionLabel = copy.matrix.actions[action];
        const kind = fieldListKindOf(subject, action);
        const key = cellKey(ref);
        const messages = errors.get(key) ?? [];
        const badJson = invalidConditions.has(key);
        return (
          <div key={action} className="grid content-start gap-3">
            <h3 className="m-0 text-sm font-semibold">{actionLabel}</h3>
            {kind !== null && contentType !== undefined ? (
              <FieldPicker
                legend={
                  kind === 'readableFields'
                    ? copy.fields.readable
                    : copy.fields.writable(actionLabel)
                }
                fields={contentFields}
                value={first[kind]}
                disabled={!editable}
                masksSensitiveFields={kind === 'readableFields' && masksSensitiveFields(roleSlug)}
                emptyHint={
                  kind === 'readableFields'
                    ? copy.fields.noneSelected
                    : copy.fields.noneSelectedWrite
                }
                onChange={(list) => onChange((current) => setFieldList(current, ref, kind, list))}
              />
            ) : null}
            <ConditionsEditor
              actionLabel={actionLabel}
              text={cell.conditionsText}
              disabled={!editable}
              isJsonInvalid={badJson}
              shouldForceOpen={badJson || messages.length > 0}
              onChange={(text) => onChange((current) => setConditionsText(current, ref, text))}
            />
            {cell.rows.length > 1 ? (
              <p className="m-0 text-sm text-muted-foreground">
                {copy.matrix.extraRows(cell.rows.length - 1)}
              </p>
            ) : null}
            {messages.length > 0 ? (
              <ul className="m-0 grid list-none gap-1 p-0 text-sm text-destructive-strong">
                {[...new Set(messages)].map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}

function ConditionsEditor({
  actionLabel,
  text,
  disabled,
  isJsonInvalid,
  shouldForceOpen,
  onChange,
}: {
  actionLabel: string;
  text: string;
  disabled: boolean;
  isJsonInvalid: boolean;
  shouldForceOpen: boolean;
  onChange: (text: string) => void;
}) {
  const copy = useScreenText('access').access;
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <details
      className="group rounded-item bg-muted"
      open={shouldForceOpen || text.trim() !== '' ? true : undefined}
    >
      <summary
        className={`cursor-pointer rounded-item px-3 py-2 text-sm font-medium ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
      >
        {copy.conditions.summary(actionLabel)}
      </summary>
      <div className="grid gap-1.5 px-3 pb-3">
        <label htmlFor={id} className="text-sm font-medium">
          {copy.conditions.label(actionLabel)}
        </label>
        <Textarea
          id={id}
          value={text}
          disabled={disabled}
          spellCheck={false}
          rows={4}
          aria-invalid={isJsonInvalid || undefined}
          aria-describedby={isJsonInvalid ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => onChange(event.target.value)}
          className="font-mono text-sm"
        />
        <p id={hintId} className="m-0 text-sm text-muted-foreground">
          {copy.conditions.hint}
        </p>
        {isJsonInvalid ? (
          <p id={errorId} className="m-0 text-sm text-destructive-strong">
            {copy.conditions.invalidJson}
          </p>
        ) : null}
      </div>
    </details>
  );
}
