import { useRef, useState } from 'react';
import {
  Button,
  Card,
  FormAlert,
  SortableSheet,
  useToast,
  type ToastTone,
} from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useClampedPage } from '@components/useClampedPage';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useTablePaging } from '@components/useTablePaging';
import { useScreenText } from '@config/locales';
import { API_TOKENS_PAGE_SIZE } from '@features/access/Access.constants';
import { isForbidden } from '@features/access/Access.errors';
import type { ApiToken } from '@features/access/api/Access.api';
import { useApiTokensQuery } from '@features/access/api/Access.queries';
import { useCallerAccess } from '@features/access/useCallerAccess';
import { useCurrentUser } from '@features/auth';

import { apiTokenColumns } from './ApiToken.columns';
import { RevokeTokenDialog, type RevokeOutcome } from './dialogs/RevokeTokenDialog';
import {
  TokenFormDialog,
  type TokenDialogOutcome,
  type TokenDialogTarget,
} from './dialogs/TokenFormDialog';

const TOKEN_TOAST_KEY = 'api-token-outcome';

/** `/api-tokens`: who may call the API with a key, and what each key may do. */
export function ApiTokensPage() {
  const text = useScreenText('access');
  const copy = text.access.apiTokens;
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(API_TOKENS_PAGE_SIZE);
  const tokens = useApiTokensQuery(page, pageSize);
  const caller = useCallerAccess();
  const me = useCurrentUser();
  const [dialog, setDialog] = useState<TokenDialogTarget | null>(null);
  const [revoking, setRevoking] = useState<ApiToken | null>(null);
  const { showToast } = useToast();
  const headingRef = useRef<HTMLDivElement>(null);
  const { rememberOpener, restoreFocus } = useRestoreFocus(headingRef);

  const canCreate = caller.isReady && caller.can('api_tokens', 'create');
  const canChange = caller.isReady && caller.can('api_tokens', 'update');

  const meta = tokens.data?.meta;
  const lastPage = useClampedPage(page, setPage, meta);

  const open = (opener: HTMLElement, next: () => void) => {
    rememberOpener(opener);
    next();
  };

  const notify = (tone: ToastTone, title: string) =>
    showToast({ tone, title, key: TOKEN_TOAST_KEY });

  const onFormDone = (outcome: TokenDialogOutcome) => {
    setDialog(null);
    switch (outcome.kind) {
      case 'created':
        notify('success', copy.created(outcome.name));
        break;
      case 'updated':
        notify('success', copy.updated(outcome.name));
        break;
      case 'revoked-meanwhile':
        notify('info', copy.alreadyRevoked);
        break;
      case 'expired-meanwhile':
        notify('info', copy.alreadyExpired);
        break;
      case 'gone':
        notify('info', copy.gone);
        break;
    }
  };

  const onRevoked = (token: ApiToken, outcome: RevokeOutcome) => {
    setRevoking(null);
    if (outcome === 'gone') rememberOpener(null);
    showToast({
      tone: outcome === 'revoked' ? 'success' : 'info',
      title:
        outcome === 'revoked'
          ? copy.revoked(token.name)
          : outcome === 'gone'
            ? copy.gone
            : copy.alreadyRevoked,
      key: TOKEN_TOAST_KEY,
    });
  };

  const rows = tokens.data?.data ?? [];
  const showCreator = rows.some((token) => token.createdBy.id !== me?.id);
  const columns = apiTokenColumns({
    currentUserId: me?.id,
    showCreator,
    canChange,
    text,
    onEdit: (token, opener) => open(opener, () => setDialog({ mode: 'edit', token })),
    onRevoke: (token, opener) => open(opener, () => setRevoking(token)),
  });

  return (
    <div ref={headingRef} className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        action={
          canCreate ? (
            <Button
              type="button"
              variant="primary"
              onClick={(event) => open(event.currentTarget, () => setDialog({ mode: 'create' }))}
            >
              {copy.create}
            </Button>
          ) : null
        }
      />
      {tokens.isPending ? (
        <TableSkeleton label={copy.loading} />
      ) : tokens.isError ? (
        isForbidden(tokens.error) ? (
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={copy.loadFailed}
            isRetrying={tokens.isFetching}
            onRetry={() => void tokens.refetch()}
          />
        )
      ) : page > lastPage ? (
        <TableSkeleton label={copy.loading} />
      ) : rows.length === 0 ? (
        <div className="grid justify-items-start gap-1">
          <p className="m-0 font-medium">{copy.empty}</p>
          <p className="m-0 text-sm text-muted-foreground">
            {canCreate ? copy.emptyHint : copy.emptyHintReadOnly}
          </p>
        </div>
      ) : (
        <Card padding="flush" className="relative overflow-x-auto shadow-card">
          <SortableSheet
            className="rounded-none border-0"
            caption={copy.tableLabel}
            columns={columns}
            rows={rows}
            getRowId={(token) => token.id}
            getRowLabel={(token) => token.name}
          />
          {tokens.data === undefined ? null : (
            <Pagination
              meta={tokens.data.meta}
              count={rows.length}
              onPage={setPage}
              copy={copy.pagination}
              sizes={sizes}
              onPageSize={setPageSize}
            />
          )}
        </Card>
      )}
      <TokenFormDialog
        target={dialog}
        onClose={() => setDialog(null)}
        onDone={onFormDone}
        onCloseAutoFocus={restoreFocus}
      />
      <RevokeTokenDialog
        token={revoking}
        onClose={() => setRevoking(null)}
        onDone={onRevoked}
        onCloseAutoFocus={restoreFocus}
      />
    </div>
  );
}
