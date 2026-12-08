import * as React from 'react';
import { cn } from 'cn';

import { CONTROL_FOCUS_WITHIN_CLASSES } from '@/components/ui/Control.constants';

import type { JsonEditorHandle } from './JsonCodeEditor.setup';

export type JsonCodeEditorProps = {
  value: string;
  onChange?: (text: string) => void;
  onBlur?: () => void;
  id?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean;
  /** Focus the editor as soon as it has mounted (it loads lazily, so native autofocus cannot). */
  autoFocus?: boolean | undefined;
  placeholder?: string | undefined;
  'aria-invalid'?: boolean | 'true' | 'false' | undefined;
  'aria-describedby'?: string | undefined;
  'aria-labelledby'?: string | undefined;
  'aria-label'?: string | undefined;
  className?: string | undefined;
};

type EditorAttributeProps = Pick<
  JsonCodeEditorProps,
  'id' | 'aria-invalid' | 'aria-describedby' | 'aria-labelledby' | 'aria-label'
>;

function contentAttributes(props: EditorAttributeProps): Record<string, string> {
  const attributes: Record<string, string> = {};
  if (props.id) attributes.id = props.id;
  if (props['aria-invalid'] !== undefined)
    attributes['aria-invalid'] = String(props['aria-invalid']);
  if (props['aria-describedby']) attributes['aria-describedby'] = props['aria-describedby'];
  if (props['aria-labelledby']) attributes['aria-labelledby'] = props['aria-labelledby'];
  if (props['aria-label']) attributes['aria-label'] = props['aria-label'];
  return attributes;
}

/**
 * A JSON editor on the code surface: syntax colours, line numbers, folding and a
 * parse-error mark. CodeMirror is loaded on the first mount from a separate chunk,
 * so the barrel stays free of it; until it arrives the frame keeps the JSON min
 * height. The frame grows with the text between the JSON height tokens and scrolls
 * inside past the max; `className` is merged onto it. Tab and Shift+Tab leave the
 * editor. `value` set from outside replaces the text without reformatting it.
 */
function JsonCodeEditor({
  value,
  onChange,
  onBlur,
  disabled = false,
  readOnly = false,
  autoFocus = false,
  placeholder,
  className,
  ...attributeProps
}: JsonCodeEditorProps) {
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const handleRef = React.useRef<JsonEditorHandle | null>(null);
  const latest = {
    value,
    onChange,
    onBlur,
    disabled,
    readOnly,
    placeholder,
    attributes: contentAttributes(attributeProps),
    autoFocus,
  };
  const latestRef = React.useRef(latest);
  React.useEffect(() => {
    latestRef.current = latest;
  });

  React.useEffect(() => {
    let cancelled = false;
    void import('./JsonCodeEditor.setup').then(({ createJsonEditor }) => {
      const frame = frameRef.current;
      if (cancelled || !frame) return;
      const initial = latestRef.current;
      handleRef.current = createJsonEditor({
        parent: frame,
        doc: initial.value,
        placeholder: initial.placeholder,
        readOnly: initial.readOnly,
        disabled: initial.disabled,
        attributes: initial.attributes,
        onChange: (text) => latestRef.current.onChange?.(text),
        onBlur: () => latestRef.current.onBlur?.(),
      });
      if (initial.autoFocus) handleRef.current.focus();
    });
    return () => {
      cancelled = true;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    const handle = handleRef.current;
    if (handle && handle.getDoc() !== value) handle.setDoc(value);
  }, [value]);

  React.useEffect(() => {
    handleRef.current?.setState({ readOnly, disabled });
  }, [readOnly, disabled]);

  // The content node is a contenteditable div, which a label cannot activate natively.
  const labelTargetId = attributeProps.id;
  React.useEffect(() => {
    if (!labelTargetId) return;
    const focusOnLabelClick = (event: MouseEvent) => {
      const label = event.target instanceof Element ? event.target.closest('label') : null;
      if (label?.htmlFor === labelTargetId) handleRef.current?.focus();
    };
    document.addEventListener('click', focusOnLabelClick);
    return () => document.removeEventListener('click', focusOnLabelClick);
  }, [labelTargetId]);

  const attributesKey = JSON.stringify(latest.attributes);
  React.useEffect(() => {
    handleRef.current?.setAttributes(JSON.parse(attributesKey) as Record<string, string>);
  }, [attributesKey]);

  return (
    <div
      ref={frameRef}
      data-slot="json-code-editor"
      aria-disabled={disabled || undefined}
      className={cn(
        'border-input bg-code text-code-foreground rounded-control duration-fast flex max-h-(--json-input-max-height) min-h-(--json-input-min-height) w-full min-w-0 overflow-hidden border transition-[color,box-shadow]',
        CONTROL_FOCUS_WITHIN_CLASSES,
        'has-[[aria-invalid=true]]:border-destructive has-[[aria-invalid=true]]:ring-destructive/20',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    />
  );
}

export { JsonCodeEditor };
