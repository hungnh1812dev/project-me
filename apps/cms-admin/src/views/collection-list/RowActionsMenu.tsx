import { useState, type ReactNode } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  useToast,
} from '@abyss/form-commons';
import { ConfirmDialog } from '@components/ConfirmDialog';
import { contentEditPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import type { DocumentListItem } from '@features/content/api/Content.api';
import { invalidateDocumentQueries } from '@features/content/api/Content.queries';
import { useContentApi } from '@features/content/api/ContentApi.context';
import { toSaveError } from '@features/content/Content.errors';
import {
  lifecycleActionsOf,
  type LifecycleRights,
} from '@features/content/DocumentLifecycle.rules';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EllipsisVertical } from 'lucide-react';
import { Link } from 'react-router';

const ROW_ACTIONS_ATTRIBUTE = 'data-row-actions';
const ROW_ACTION_TOAST_KEY = 'row-action';

type RowAction = 'publish' | 'unpublish' | 'delete';
type ConfirmedRowAction = Exclude<RowAction, 'publish'>;

/** The menu's items for one row: the edit page's lifecycle rule; discard has no place in a list. */
function rowMenuOf(rights: LifecycleRights, row: DocumentListItem, draftAndPublish: boolean) {
  return lifecycleActionsOf({
    rights,
    publishState: row.publishState,
    draftAndPublish,
    writesEveryField: false,
  });
}

function hasRowActions(rights: LifecycleRights, row: DocumentListItem, draftAndPublish: boolean) {
  const menu = rowMenuOf(rights, row, draftAndPublish);
  return menu.edit.isShown || menu.publish.isShown || menu.unpublish.isShown || menu.delete.isShown;
}

interface RowActionsMenuProps {
  slug: string;
  row: DocumentListItem;
  name: string;
  draftAndPublish: boolean;
  rights: LifecycleRights;
  /** An action is running or waiting for its confirm; items stay listed but cannot start another. */
  isBusy: boolean;
  /** This row's own action is running: the menu button shows the spinner but keeps focus. */
  isRunning: boolean;
  onAct: (action: RowAction, row: DocumentListItem) => void;
}

/** The "Row actions" button of one list row and its menu (CE-22); nothing when no item is shown. */
export function RowActionsMenu({
  slug,
  row,
  name,
  draftAndPublish,
  rights,
  isBusy,
  isRunning,
  onAct,
}: RowActionsMenuProps) {
  const copy = useScreenText('content').content.collection.rowActions;
  const menu = rowMenuOf(rights, row, draftAndPublish);
  if (!hasRowActions(rights, row, draftAndPublish)) return null;
  const isDeleteAfterOthers =
    menu.delete.isShown && (menu.edit.isShown || menu.publish.isShown || menu.unpublish.isShown);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant="ghost"
          label={copy.menuLabel(name)}
          aria-busy={isRunning || undefined}
          {...{ [ROW_ACTIONS_ATTRIBUTE]: row.documentId }}
        >
          {isRunning ? (
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-current/(--spinner-ring) border-t-current/(--spinner-head)"
            />
          ) : (
            <EllipsisVertical aria-hidden="true" />
          )}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {menu.edit.isShown ? (
          <DropdownMenuItem asChild>
            <Link to={contentEditPath(slug, row.documentId)}>{copy.edit}</Link>
          </DropdownMenuItem>
        ) : null}
        {menu.publish.isShown ? (
          <DropdownMenuItem
            disabled={!menu.publish.isEnabled || isBusy}
            onSelect={() => onAct('publish', row)}
          >
            {copy.publish}
          </DropdownMenuItem>
        ) : null}
        {menu.unpublish.isShown ? (
          <DropdownMenuItem
            variant="destructive"
            disabled={!menu.unpublish.isEnabled || isBusy}
            onSelect={() => onAct('unpublish', row)}
          >
            {copy.unpublish}
          </DropdownMenuItem>
        ) : null}
        {isDeleteAfterOthers ? <DropdownMenuSeparator /> : null}
        {menu.delete.isShown ? (
          <DropdownMenuItem
            variant="destructive"
            disabled={isBusy}
            onSelect={() => onAct('delete', row)}
          >
            {copy.delete}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface PendingConfirm {
  action: ConfirmedRowAction;
  row: DocumentListItem;
  name: string;
  /** A delete that went through moves focus here, since the row's own button goes away. */
  nextRowId: string | undefined;
  /** Whose button gets focus when the dialog has closed; none means the table. */
  focusRowId: string | undefined;
  isOpen: boolean;
}

interface RowActionsInput {
  slug: string;
  rows: readonly DocumentListItem[];
  nameOf: (row: DocumentListItem) => string;
  draftAndPublish: boolean;
  rights: LifecycleRights;
}

/**
 * Runs the row menu's actions (CE-22): Publish at once, Unpublish and Delete after a confirm,
 * then reloads the list and puts focus back. `renderRowActions` is the table's last column,
 * `dialog` the one confirm dialog, `setRegion` the ref callback of the element that wraps the table.
 */
export function useRowActions({ slug, rows, nameOf, draftAndPublish, rights }: RowActionsInput) {
  const text = useScreenText('content');
  const copy = text.content;
  const rowCopy = copy.collection.rowActions;
  const api = useContentApi();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [region, setRegion] = useState<HTMLDivElement | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const focusRowButton = (documentId: string | undefined) => {
    const button = Array.from(
      region?.querySelectorAll<HTMLElement>(`[${ROW_ACTIONS_ATTRIBUTE}]`) ?? [],
    ).find((candidate) => candidate.getAttribute(ROW_ACTIONS_ATTRIBUTE) === documentId);
    const target = button ?? region ?? document.querySelector<HTMLElement>('h1');
    target?.focus();
  };
  const closeConfirm = (hasDeletedRow = false) =>
    setConfirm((current) =>
      current === null
        ? null
        : {
            ...current,
            isOpen: false,
            focusRowId:
              hasDeletedRow && current.action === 'delete'
                ? current.nextRowId
                : current.row.documentId,
          },
    );

  const run = useMutation({
    mutationFn: async ({ action, row }: { action: RowAction; row: DocumentListItem }) => {
      if (action === 'publish') await api.publishDocument(slug, row.documentId, row.version);
      else if (action === 'unpublish') await api.unpublishDocument(slug, row.documentId);
      else await api.deleteDocument(slug, row.documentId);
    },
    onSuccess: async (_, { action, row }) => {
      await invalidateDocumentQueries(queryClient, slug, row.documentId);
      closeConfirm(true);
      const name = nameOf(row);
      showToast({
        tone: 'success',
        title: {
          publish: rowCopy.published(name),
          unpublish: rowCopy.unpublished(name),
          delete: rowCopy.deleted(name),
        }[action],
        key: ROW_ACTION_TOAST_KEY,
      });
    },
    onError: async (failure, { row }) => {
      await invalidateDocumentQueries(queryClient, slug, row.documentId);
      closeConfirm();
      const error = toSaveError(failure, text);
      showToast({
        tone: error.tone,
        title: error.conflict ? rowCopy.conflict(nameOf(row)) : error.message,
        key: ROW_ACTION_TOAST_KEY,
      });
    },
  });

  const act = (action: RowAction, row: DocumentListItem) => {
    if (action === 'publish') {
      run.mutate({ action, row });
      return;
    }
    const next = rows[rows.findIndex((candidate) => candidate.documentId === row.documentId) + 1];
    setConfirm({
      action,
      row,
      name: nameOf(row),
      nextRowId: next?.documentId,
      focusRowId: row.documentId,
      isOpen: true,
    });
  };

  const isBusy = run.isPending || confirm?.isOpen === true;
  const dialogText = copy.actions.unpublishDialog;
  const isDelete = confirm?.action === 'delete';
  const dialog = (
    <ConfirmDialog
      open={confirm?.isOpen === true}
      title={isDelete ? rowCopy.deleteDialog.title(confirm.name) : dialogText.title}
      description={
        isDelete ? copy.bulk.deleteDialog.description(draftAndPublish) : dialogText.description
      }
      cancelLabel={isDelete ? rowCopy.deleteDialog.cancel : dialogText.cancel}
      confirmLabel={isDelete ? rowCopy.deleteDialog.confirm : dialogText.confirm}
      confirmVariant={isDelete ? 'destructive' : 'warning'}
      isRunning={run.isPending}
      onConfirm={() => {
        if (confirm !== null) run.mutate({ action: confirm.action, row: confirm.row });
      }}
      onCancel={() => closeConfirm()}
      onCloseFocus={() => focusRowButton(confirm?.focusRowId)}
    />
  );

  return {
    setRegion,
    hasAnyActions: rows.some((row) => hasRowActions(rights, row, draftAndPublish)),
    renderRowActions: (row: DocumentListItem): ReactNode => (
      <RowActionsMenu
        slug={slug}
        row={row}
        name={nameOf(row)}
        draftAndPublish={draftAndPublish}
        rights={rights}
        isBusy={isBusy}
        isRunning={run.isPending && run.variables.row.documentId === row.documentId}
        onAct={act}
      />
    ),
    dialog,
  };
}
