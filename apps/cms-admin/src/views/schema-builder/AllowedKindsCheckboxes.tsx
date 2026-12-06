import { Checkbox, Label } from '@abyss/form-commons';
import { useScreenText } from '@configs/locales';
import { MEDIA_KINDS, type MediaKind } from '@features/media';

interface AllowedKindsCheckboxesProps {
  /** The field's `allowedKinds` as held; `undefined` means every kind is allowed. */
  allowedKinds: readonly string[] | undefined;
  /** Live-check messages that point at the key. */
  errors: readonly string[];
  /** The new list in `MEDIA_KINDS` order, or `undefined` when every kind is allowed again. */
  onChange: (kinds: readonly MediaKind[] | undefined) => void;
}

/** One checkbox per file kind of a media field; all checked while the key is absent, the last checked one cannot be cleared. */
export function AllowedKindsCheckboxes({
  allowedKinds,
  errors,
  onChange,
}: AllowedKindsCheckboxesProps) {
  const text = useScreenText('schemaBuilder').schemaBuilder.property.allowedKinds;
  const checkedKinds = MEDIA_KINDS.filter((kind) => allowedKinds?.includes(kind) ?? true);
  const isLastChecked = (kind: MediaKind) => checkedKinds.length === 1 && checkedKinds[0] === kind;
  const toggle = (kind: MediaKind, isChecked: boolean) => {
    const next = MEDIA_KINDS.filter((other) =>
      other === kind ? isChecked : checkedKinds.includes(other),
    );
    onChange(next.length === MEDIA_KINDS.length ? undefined : next);
  };
  const hintId = 'schema-field-allowed-kinds-hint';
  return (
    <fieldset className="m-0 grid gap-2 border-0 p-0">
      <legend className="p-0 text-sm font-medium">{text.legend}</legend>
      {MEDIA_KINDS.map((kind) => (
        <div key={kind} className="flex items-center gap-2">
          <Checkbox
            id={`schema-field-allowed-kinds-${kind}`}
            checked={checkedKinds.includes(kind)}
            disabled={isLastChecked(kind)}
            aria-describedby={isLastChecked(kind) ? hintId : undefined}
            onCheckedChange={(checked) => toggle(kind, checked === true)}
          />
          <Label htmlFor={`schema-field-allowed-kinds-${kind}`}>{text.kinds[kind]}</Label>
        </div>
      ))}
      {checkedKinds.length === 1 ? (
        <p id={hintId} className="m-0 text-sm text-muted-foreground">
          {text.atLeastOne}
        </p>
      ) : null}
      {errors.length === 0 ? null : (
        <p role="alert" className="m-0 text-sm text-destructive-strong">
          {errors.join(' ')}
        </p>
      )}
    </fieldset>
  );
}
