import { useState } from 'react';
import { Button, FormAlert } from '@abyss/form-commons';
import { Modal, ModalActions } from '@components/Modal';
import { useScreenText } from '@config/locales';
import { useLoadSchemaFile, useSchemaFiles, type SchemaFileEntry } from '@features/content-types';

import type { ImportedTree } from '../canvas/SchemaTree.reducer';
import { parseSchemaJson } from '../rules/SchemaJson.rules';
import { useImportRefusalMessage } from './ImportSchemaDialog';

interface OpenSchemaDialogProps {
  onLoad: (tree: ImportedTree) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

const nameOf = (entry: SchemaFileEntry) => entry.displayName ?? entry.slug;

/** Pick a content type from the schema folder; a refused file keeps the dialog and the current work (SB-20). */
export function OpenSchemaDialog({ onLoad, onClose, onCloseAutoFocus }: OpenSchemaDialogProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  const files = useSchemaFiles(true);
  const loadFile = useLoadSchemaFile();
  const refusalMessage = useImportRefusalMessage();
  const [chosen, setChosen] = useState<SchemaFileEntry | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const choose = (entry: SchemaFileEntry) => {
    setChosen(entry);
    setRefusal(null);
    loadFile.mutate(entry.slug, {
      onSuccess: (text) => {
        const result = parseSchemaJson(text);
        if (result.ok) onLoad(result.tree);
        else setRefusal(refusalMessage(result.refusal));
      },
    });
  };

  const isLoadingList = files.isLoading;
  const hasListFailed = !isLoadingList && files.isError;
  const hasFileFailed = loadFile.isError && chosen !== null;
  const entries = files.data ?? [];

  const retry = () => {
    if (hasFileFailed && chosen !== null) choose(chosen);
    else void files.refetch();
  };

  let body;
  if (isLoadingList) {
    body = (
      <output className="m-0 block text-sm text-muted-foreground">{copy.openSchema.loading}</output>
    );
  } else if (hasListFailed) {
    body = null;
  } else if (entries.length === 0) {
    body = <p className="m-0 text-sm text-muted-foreground">{copy.openSchema.empty}</p>;
  } else {
    body = (
      <ul
        aria-label={copy.openSchema.listLabel}
        aria-busy={loadFile.isPending}
        className="m-0 grid max-h-80 list-none gap-1 overflow-y-auto p-0"
      >
        {entries.map((entry) => (
          <li key={entry.slug}>
            <button
              type="button"
              disabled={loadFile.isPending}
              onClick={() => choose(entry)}
              className="duration-fast flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-control border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring active:bg-accent-pressed disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="font-medium">{nameOf(entry)}</span>
              {entry.displayName === null ? null : (
                <span className="text-muted-foreground">{entry.slug}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Modal
      title={copy.openSchema.title}
      description={copy.openSchema.description}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <div className="grid gap-4">
        {body}
        {loadFile.isPending && chosen !== null ? (
          <output className="m-0 block text-sm text-muted-foreground">
            {copy.openSchema.loadingFile(nameOf(chosen))}
          </output>
        ) : null}
        {hasListFailed || hasFileFailed ? (
          <FormAlert tone="error">{copy.openSchema.unavailable}</FormAlert>
        ) : null}
        {refusal === null ? null : <FormAlert tone="error">{refusal}</FormAlert>}
        <ModalActions>
          {hasListFailed || hasFileFailed ? (
            <Button type="button" onClick={retry}>
              {copy.openSchema.retry}
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            {copy.openSchema.cancel}
          </Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
