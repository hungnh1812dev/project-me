import { useState, type FormEvent } from 'react';
import { Button, FormAlert, Input, JsonCodeEditor, Label } from '@abyss/form-commons';
import { Modal, ModalActions } from '@components/Modal';
import { useScreenText } from '@config/locales';

import {
  MAX_IMPORT_DEPTH,
  MAX_IMPORT_FIELDS,
  type ImportedTree,
} from '../canvas/SchemaTree.reducer';
import { parseSchemaJson, type ImportRefusal } from '../rules/SchemaJson.rules';

interface ImportSchemaDialogProps {
  onLoad: (tree: ImportedTree) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** The one message of a refused schema text; shared by the import and open dialogs. */
export function useImportRefusalMessage() {
  const copy = useScreenText('schemaBuilder').schemaBuilder.import;
  return (refusal: ImportRefusal): string => {
    if (refusal === 'tooManyFields') return copy.refusal.tooManyFields(MAX_IMPORT_FIELDS);
    if (refusal === 'tooDeep') return copy.refusal.tooDeep(MAX_IMPORT_DEPTH);
    return copy.refusal[refusal];
  };
}

/** Pick a `.json` file or paste its text; a refused text keeps the current work (SB-3). */
export function ImportSchemaDialog({ onLoad, onClose, onCloseAutoFocus }: ImportSchemaDialogProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.import;
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const refusalMessage = useImportRefusalMessage();

  const readFile = async (file: File | undefined) => {
    if (file === undefined) return;
    try {
      setText(await file.text());
      setMessage(null);
    } catch {
      setMessage(copy.readFailed);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() === '') {
      setMessage(copy.empty);
      return;
    }
    const result = parseSchemaJson(text);
    if (!result.ok) {
      setMessage(refusalMessage(result.refusal));
      return;
    }
    onLoad(result.tree);
  };

  return (
    <Modal
      title={copy.title}
      description={copy.description}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor="schema-import-file">{copy.fileLabel}</Label>
          <Input
            id="schema-import-file"
            type="file"
            accept={copy.fileAccept}
            onChange={(event) => void readFile(event.target.files?.[0])}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="schema-import-text">{copy.textLabel}</Label>
          <JsonCodeEditor
            id="schema-import-text"
            aria-label={copy.textLabel}
            className="min-h-48"
            placeholder={copy.textPlaceholder}
            value={text}
            onChange={(next) => {
              setText(next);
              setMessage(null);
            }}
          />
        </div>
        {message === null ? null : <FormAlert tone="error">{message}</FormAlert>}
        <ModalActions>
          <Button type="button" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" variant="primary">
            {copy.submit}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
