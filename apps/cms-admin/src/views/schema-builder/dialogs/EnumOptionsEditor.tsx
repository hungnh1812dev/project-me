import { useRef } from 'react';
import { Button, IconButton, Input } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';

interface EnumOptionsEditorProps {
  options: readonly string[];
  error: string | undefined;
  /** Messages by option position, for errors that point at one entry. */
  entryErrors: ReadonlyMap<number, string>;
  onChange: (options: readonly string[]) => void;
}

/** One text input per option with remove, move up, move down and Add option; each change is the new list. */
export function EnumOptionsEditor({
  options,
  error,
  entryErrors,
  onChange,
}: EnumOptionsEditorProps) {
  const text = useScreenText('schemaBuilder').schemaBuilder.property.options;
  const container = useRef<HTMLFieldSetElement>(null);
  const replaceAt = (index: number, value: string) =>
    onChange(options.map((option, position) => (position === index ? value : option)));
  const swap = (index: number, other: number) => {
    const next = [...options];
    [next[index], next[other]] = [next[other]!, next[index]!];
    onChange(next);
  };
  const focusOptionAt = (index: number) =>
    requestAnimationFrame(() =>
      container.current?.querySelector<HTMLElement>(`[data-option-index="${index}"]`)?.focus(),
    );
  return (
    <fieldset ref={container} className="m-0 grid gap-2 border-0 p-0">
      <legend className="p-0 text-sm font-medium">{text.label}</legend>
      {options.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">{text.empty}</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {options.map((option, index) => (
            // Options are plain text with no id; the position is the identity.
            <li key={index} className="grid gap-1">
              <div className="flex items-center gap-1">
                <Input
                  aria-label={text.option(index + 1)}
                  aria-invalid={entryErrors.has(index) || undefined}
                  data-option-index={index}
                  value={option}
                  autoComplete="off"
                  onChange={(event) => replaceAt(index, event.target.value)}
                />
                <IconButton
                  type="button"
                  variant="ghost"
                  label={text.moveUp(index + 1)}
                  disabled={index === 0}
                  onClick={() => swap(index, index - 1)}
                >
                  <ArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton
                  type="button"
                  variant="ghost"
                  label={text.moveDown(index + 1)}
                  disabled={index === options.length - 1}
                  onClick={() => swap(index, index + 1)}
                >
                  <ArrowDown aria-hidden="true" />
                </IconButton>
                <IconButton
                  type="button"
                  variant="ghost"
                  label={text.remove(index + 1)}
                  onClick={() => onChange(options.filter((_, position) => position !== index))}
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </div>
              {entryErrors.has(index) ? (
                <p role="alert" className="m-0 text-sm text-destructive-strong">
                  {entryErrors.get(index)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button
          type="button"
          onClick={() => {
            onChange([...options, '']);
            focusOptionAt(options.length);
          }}
        >
          {text.add}
        </Button>
      </div>
      {error === undefined ? null : (
        <p role="alert" className="m-0 text-sm text-destructive-strong">
          {error}
        </p>
      )}
    </fieldset>
  );
}
