import { Card, Checkbox, Field, Input, Label, NativeSelect } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';

import type { SchemaTree } from '../canvas/SchemaTree.reducer';

const KIND_VALUES = ['collection', 'single'] as const;
const DEFAULT_KIND = 'collection';

type TypeKey = 'slug' | 'displayName' | 'kind' | 'draftAndPublish';

interface TypeKeysFormProps {
  tree: SchemaTree;
  /** An opened type keeps its slug: the schema file and its migrations are named by it (SB-8). */
  isSlugLocked: boolean;
  /** The check's messages for one type key, or `undefined` when it has none. */
  keyErrors: (key: TypeKey) => string | undefined;
  onSetKey: (key: TypeKey, value: string | boolean) => void;
}

/** The type keys card: `slug`, `displayName`, `kind` and `draftAndPublish` (SB-8). */
export function TypeKeysForm({ tree, isSlugLocked, keyErrors, onSetKey }: TypeKeysFormProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.typeKeys;
  const kind = tree.kind ?? DEFAULT_KIND;
  const kindValues = (KIND_VALUES as readonly string[]).includes(kind)
    ? KIND_VALUES
    : [...KIND_VALUES, kind];
  const draftAndPublishError = keyErrors('draftAndPublish');

  return (
    <Card className="grid gap-4">
      <h2 className="m-0 text-base leading-6 font-medium">{copy.heading}</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label={copy.slug}
          description={isSlugLocked ? copy.slugLockedHint : copy.slugHint}
          error={keyErrors('slug')}
        >
          {(control) => (
            <Input
              {...control}
              value={tree.slug}
              readOnly={isSlugLocked}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onSetKey('slug', event.target.value)}
            />
          )}
        </Field>
        <Field label={copy.displayName} error={keyErrors('displayName')}>
          {(control) => (
            <Input
              {...control}
              value={tree.displayName ?? ''}
              onChange={(event) => onSetKey('displayName', event.target.value)}
            />
          )}
        </Field>
        <Field label={copy.kind} error={keyErrors('kind')}>
          {(control) => (
            <NativeSelect
              {...control}
              value={kind}
              onChange={(event) => onSetKey('kind', event.target.value)}
            >
              {kindValues.map((value) => (
                <option key={value} value={value}>
                  {value in copy.kindOptions
                    ? copy.kindOptions[value as keyof typeof copy.kindOptions]
                    : value}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <div className="grid content-start gap-1.5">
          <div className="flex items-center gap-2 sm:pt-7">
            <Checkbox
              id="schema-draft-and-publish"
              checked={tree.draftAndPublish ?? true}
              onCheckedChange={(checked) => onSetKey('draftAndPublish', checked === true)}
            />
            <Label htmlFor="schema-draft-and-publish">{copy.draftAndPublish}</Label>
          </div>
          <p className="m-0 text-sm text-muted-foreground">{copy.draftAndPublishHint}</p>
          {draftAndPublishError === undefined ? null : (
            <p className="m-0 text-sm text-destructive-strong">{draftAndPublishError}</p>
          )}
        </div>
      </div>
    </Card>
  );
}
