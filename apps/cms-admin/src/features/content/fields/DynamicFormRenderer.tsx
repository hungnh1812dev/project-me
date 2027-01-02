import { Field, Input } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import { Lock } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';

import { FIELD_COLUMN_SPAN } from '../Content.constants';
import { ComponentList } from '../items/ComponentList';
import { adapterFor } from './Field.registry';
import type { FieldNode } from './FieldTree.rules';

export interface DynamicFormRendererProps {
  fields: readonly FieldNode[];
  /** Paths (no item indexes) the caller's role cannot read. */
  masked: ReadonlySet<string>;
  /** Form path of the object holding these fields; '' at the root. */
  prefix?: string;
  /** 1 at the root's components; deeper levels are indented. */
  depth?: number;
}

/**
 * Renders a content type's fields inside a react-hook-form `FormProvider`.
 * Each field type maps to an input through `Field.registry`; masked fields
 * are read-only "Protected (***)" and are left out of the payload.
 */
export function DynamicFormRenderer({
  fields,
  masked,
  prefix = '',
  depth = 1,
}: DynamicFormRendererProps) {
  const copy = useScreenText('content').content;
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-6">
      {fields.map((node) => {
        const name = prefix === '' ? node.name : `${prefix}.${node.name}`;
        if (masked.has(node.path)) {
          return (
            <div key={node.path} className={spanOf(node)}>
              <ProtectedField label={node.label} group={node.children.length > 0} />
            </div>
          );
        }
        if (node.children.length > 0) {
          return (
            <div key={node.path} className={FIELD_COLUMN_SPAN.full}>
              <ComponentList node={node} name={name} masked={masked} depth={depth} />
            </div>
          );
        }
        const adapter = adapterFor(node.type);
        if (!adapter.editable) {
          return (
            <div key={node.path} className={spanOf(node)}>
              <ReadOnlyField name={name} label={node.label} />
            </div>
          );
        }
        return (
          <div key={node.path} className={spanOf(node)}>
            {adapter.render({
              name,
              label: node.label,
              options: node.options,
              allowedKinds: node.allowedKinds,
              isRequired: node.isRequired,
              isUnsigned: node.isUnsigned,
              copy,
            })}
          </div>
        );
      })}
    </div>
  );
}

function spanOf(node: FieldNode): string {
  return FIELD_COLUMN_SPAN[node.width];
}

/** A field the role cannot read: fixed text, nothing to edit or send. */
function ProtectedField({ label, group }: { label: string; group: boolean }) {
  const copy = useScreenText('content').content;
  return (
    <Field label={label} description={group ? copy.protectedGroup(label) : copy.protectedHint}>
      {(control) => (
        <div className="relative">
          <Lock
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            {...control}
            readOnly
            value={copy.protectedValue}
            className="bg-muted pl-9 text-muted-foreground"
          />
        </div>
      )}
    </Field>
  );
}

/** A field type whose editor is not built yet: shows the stored value only. */
function ReadOnlyField({ name, label }: { name: string; label: string }) {
  const copy = useScreenText('content').content;
  const { control } = useFormContext();
  const value: unknown = useWatch({ control, name });
  const shown =
    typeof value === 'string' || typeof value === 'number' ? String(value) : copy.emptyValue;
  return (
    <Field label={label} description={copy.notEditableYet}>
      {(controlProps) => (
        <Input
          {...controlProps}
          readOnly
          value={shown}
          className="bg-muted text-muted-foreground"
        />
      )}
    </Field>
  );
}
