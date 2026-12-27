import { useRef, useState } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  useToast,
} from '@abyss/form-commons';
import { ConfirmDialog } from '@components/ConfirmDialog';
import { useScreenText } from '@config/locales';
import type { PermissionAction } from '@features/access';
import { useCallerAccess } from '@features/access/useCallerAccess';
import type { DocumentRecord } from '@features/content/api/Content.api';
import { invalidateDocumentQueries } from '@features/content/api/Content.queries';
import { useContentApi } from '@features/content/api/ContentApi.context';
import { toSaveError } from '@features/content/Content.errors';
import { lifecycleActionsOf } from '@features/content/DocumentLifecycle.rules';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EllipsisVertical } from 'lucide-react';

/** Mutation key of every write that reloads the draft of a type's open document. */
export const documentWriteKey = (slug: string) => ['document-write', slug] as const;

const LIFECYCLE_TOAST_KEY = 'document-lifecycle';

type ConfirmedAction = 'unpublish' | 'discard';

interface DocumentActionsProps {
  slug: string;
  /** A single type: its lifecycle calls carry no document id. */
  isSingle: boolean;
  /** The loaded draft; null while creating (Save only). */
  record: DocumentRecord | null;
  /** Save, Publish and the rest apply to draft-and-publish types only. */
  draftAndPublish: boolean;
  rootFieldNames: readonly string[];
  isFormDirty: boolean;
  isSaving: boolean;
  onFailure: (failure: unknown) => void;
}

/**
 * The actions in the panel header: Save (the one primary), and for a saved
 * draft-and-publish document Publish and a "More actions" menu with Unpublish
 * and Discard (CE-18, ADM-6). Unpublish and Discard confirm first.
 */
export function DocumentActions({
  slug,
  isSingle,
  record,
  draftAndPublish,
  rootFieldNames,
  isFormDirty,
  isSaving,
  onFailure,
}: DocumentActionsProps) {
  const content = useScreenText('content');
  const copy = content.content.actions;
  const api = useContentApi();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const access = useCallerAccess();
  const [confirming, setConfirming] = useState<ConfirmedAction | null>(null);
  // The dialog stays mounted with its last action so Radix can run its close
  // focus handling; it only restores focus to a DialogTrigger, which the menu
  // trigger is not, so focus goes back to it by hand.
  const [lastConfirmed, setLastConfirmed] = useState<ConfirmedAction>('unpublish');
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const askToConfirm = (action: ConfirmedAction) => {
    setLastConfirmed(action);
    setConfirming(action);
  };
  const holds = (action: PermissionAction) => access.can(slug, action) || access.can('*', action);
  const actions = lifecycleActionsOf({
    rights: {
      update: holds('update'),
      publish: holds('publish'),
      unpublish: holds('unpublish'),
      delete: holds('delete'),
    },
    publishState: record?.publishState,
    draftAndPublish,
    writesEveryField: access.canWriteEveryField(slug, rootFieldNames),
  });

  const refetch = () => invalidateDocumentQueries(queryClient, slug, record?.documentId);
  const lifecycle = useMutation({
    mutationKey: documentWriteKey(slug),
    mutationFn: async (action: 'publish' | ConfirmedAction) => {
      const documentId = record?.documentId ?? '';
      const version = record?.version ?? 0;
      if (action === 'publish') {
        await (isSingle
          ? api.publishSingle(slug, version)
          : api.publishDocument(slug, documentId, version));
      } else if (action === 'unpublish') {
        await (isSingle ? api.unpublishSingle(slug) : api.unpublishDocument(slug, documentId));
      } else {
        await (isSingle
          ? api.discardSingle(slug, version)
          : api.discardDocument(slug, documentId, version));
      }
      return action;
    },
    onSuccess: async (action) => {
      setConfirming(null);
      await refetch();
      showToast({
        tone: 'success',
        title: {
          publish: copy.published,
          unpublish: copy.unpublished,
          discard: copy.discarded,
        }[action],
        key: LIFECYCLE_TOAST_KEY,
      });
    },
    onError: async (failure) => {
      setConfirming(null);
      onFailure(failure);
      // A refetch changes the version and remounts the form, which would drop the error shown with it.
      if (!toSaveError(failure, content).conflict) await refetch();
    },
  });
  const busy = lifecycle.isPending || isSaving;
  const dialogText = lastConfirmed === 'discard' ? copy.discardDialog : copy.unpublishDialog;
  const canDiscard = actions.discard.isShown;
  const canUnpublish = actions.unpublish.isShown;
  const moreActions = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton ref={menuTrigger} type="button" variant="ghost" label={copy.moreActions}>
          <EllipsisVertical aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canUnpublish ? (
          <DropdownMenuItem
            variant="destructive"
            disabled={!actions.unpublish.isEnabled || busy}
            onSelect={() => askToConfirm('unpublish')}
          >
            {copy.unpublish}
          </DropdownMenuItem>
        ) : null}
        {canDiscard ? (
          <DropdownMenuItem
            variant="destructive"
            disabled={!actions.discard.isEnabled || busy}
            onSelect={() => askToConfirm('discard')}
          >
            {copy.discard}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <fieldset className="m-0 flex min-w-0 flex-wrap items-center justify-end gap-3 border-0 p-0">
      <legend className="sr-only">{copy.group}</legend>
      <Button
        type="submit"
        variant="primary"
        loading={isSaving}
        disabled={(record !== null && !isFormDirty) || lifecycle.isPending}
      >
        {content.content.save}
      </Button>
      {actions.publish.isShown ? (
        <Button
          type="button"
          variant="success"
          loading={lifecycle.isPending && lifecycle.variables === 'publish'}
          disabled={!actions.publish.isEnabled || isFormDirty || busy}
          title={isFormDirty ? copy.publishNeedsSave : undefined}
          onClick={() => lifecycle.mutate('publish')}
        >
          {copy.publish}
        </Button>
      ) : null}
      {canUnpublish || canDiscard ? moreActions : null}
      <ConfirmDialog
        open={confirming !== null}
        title={dialogText.title}
        description={`${dialogText.description}${
          lastConfirmed === 'discard' && isFormDirty ? ` ${copy.discardDialog.unsavedEdits}` : ''
        }`}
        cancelLabel={dialogText.cancel}
        confirmLabel={dialogText.confirm}
        confirmVariant={lastConfirmed === 'discard' ? 'destructive' : 'warning'}
        onCloseFocus={() => menuTrigger.current?.focus()}
        isRunning={lifecycle.isPending}
        onConfirm={() => lifecycle.mutate(lastConfirmed)}
        onCancel={() => setConfirming(null)}
      />
    </fieldset>
  );
}
