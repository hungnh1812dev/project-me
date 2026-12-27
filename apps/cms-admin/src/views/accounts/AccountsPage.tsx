import { useRef, useState } from 'react';
import { Button, FormAlert, SortableSheet, useToast } from '@abyss/form-commons';
import {
  EmptyState,
  LoadError,
  PageHeader,
  TableCard,
  TableSkeleton,
} from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useClampedPage } from '@components/useClampedPage';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useTablePaging } from '@components/useTablePaging';
import { useScreenText } from '@config/locales';
import { ACCOUNTS_PAGE_SIZE } from '@features/access/Access.constants';
import { isForbidden } from '@features/access/Access.errors';
import {
  isReviewerAccountRows,
  type Account,
  type InvitedAccount,
  type ReviewerAccount,
} from '@features/access/api/Access.api';
import { useAccountsQuery, useRolesQuery } from '@features/access/api/Access.queries';
import { useCallerAccess } from '@features/access/useCallerAccess';
import { useCurrentUser } from '@features/auth';

import { accountColumns, reviewerAccountColumns } from './Account.columns';
import { DisableAccountDialog, type DisableOutcome } from './DisableAccountDialog';
import { InviteDialog } from './InviteDialog';

const ACCOUNT_TOAST_KEY = {
  invited: 'account-invited',
  disabled: 'account-disabled',
} as const;

/** A reviewer row has no id; name, role and date tell rows apart well enough for the sheet. */
const reviewerAccountRowId = (account: ReviewerAccount) =>
  `${account.createdAt}|${account.displayName}|${account.roleName}`;

/** `/accounts`: who can sign in; invite and disable. */
export function AccountsPage() {
  const text = useScreenText('access');
  const copy = text.access.accounts;
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(ACCOUNTS_PAGE_SIZE);
  const accounts = useAccountsQuery(page, pageSize);
  const caller = useCallerAccess();
  const roles = useRolesQuery({ enabled: !caller.isReadOnly });
  const me = useCurrentUser();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [disabling, setDisabling] = useState<Account | null>(null);
  const { showToast } = useToast();
  const headingRef = useRef<HTMLDivElement>(null);
  const { rememberOpener, restoreFocus } = useRestoreFocus(headingRef);

  const canInvite = !caller.isReadOnly && caller.isReady && caller.can('accounts', 'create');
  const canDisable = !caller.isReadOnly && caller.isReady && caller.can('accounts', 'update');
  const showActions = canDisable || canInvite;

  const meta = accounts.data?.meta;
  const lastPage = useClampedPage(page, setPage, meta);

  const columns = accountColumns({
    currentUserId: me?.id,
    showActions,
    canEnable: canDisable,
    canResend: canInvite,
    text,
    onDisable: (account, opener) => {
      rememberOpener(opener);
      setDisabling(account);
    },
  });

  const onInvited = (account: InvitedAccount) => {
    setInviteOpen(false);
    showToast({
      tone: account.invitationSent ? 'success' : 'warning',
      title: account.invitationSent ? copy.invited : copy.invitedNoEmail,
      key: ACCOUNT_TOAST_KEY.invited,
    });
  };

  const onDisabled = (account: Account, outcome: DisableOutcome) => {
    setDisabling(null);
    if (outcome === 'gone') rememberOpener(null);
    showToast({
      tone: outcome === 'disabled' ? 'success' : 'info',
      title:
        outcome === 'disabled'
          ? copy.disabled(account.displayName)
          : outcome === 'gone'
            ? copy.gone
            : copy.alreadyDisabled,
      key: ACCOUNT_TOAST_KEY.disabled,
    });
  };

  return (
    <div ref={headingRef} className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        action={
          canInvite ? (
            <Button
              type="button"
              variant="primary"
              onClick={(event) => {
                rememberOpener(event.currentTarget);
                setInviteOpen(true);
              }}
            >
              {copy.invite}
            </Button>
          ) : null
        }
      />
      {accounts.isPending ? (
        <TableSkeleton label={copy.loading} columns={columns} rowLines={2} />
      ) : accounts.isError ? (
        isForbidden(accounts.error) ? (
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={copy.loadFailed}
            isRetrying={accounts.isFetching}
            onRetry={() => void accounts.refetch()}
          />
        )
      ) : page > lastPage ? (
        <TableSkeleton label={copy.loading} columns={columns} rowLines={2} />
      ) : accounts.data.data.length === 0 ? (
        <EmptyState title={copy.empty} hint={copy.emptyHint} />
      ) : (
        <TableCard>
          {isReviewerAccountRows(accounts.data.data) ? (
            <SortableSheet
              className="rounded-none border-0"
              caption={copy.tableLabel}
              columns={reviewerAccountColumns(text)}
              rows={accounts.data.data}
              busy={accounts.isPlaceholderData}
              getRowId={reviewerAccountRowId}
              getRowLabel={(account) => account.displayName}
            />
          ) : (
            <SortableSheet
              className="rounded-none border-0"
              caption={copy.tableLabel}
              columns={columns}
              rows={accounts.data.data}
              busy={accounts.isPlaceholderData}
              getRowId={(account) => account.id}
              getRowLabel={(account) => account.displayName}
            />
          )}
          <Pagination
            meta={accounts.data.meta}
            count={accounts.data.data.length}
            onPage={setPage}
            copy={copy.pagination}
            sizes={sizes}
            onPageSize={setPageSize}
          />
        </TableCard>
      )}
      {caller.isReadOnly ? null : (
        <>
          <InviteDialog
            open={inviteOpen}
            onOpenChange={setInviteOpen}
            roles={roles.data}
            onInvited={onInvited}
            onCloseAutoFocus={restoreFocus}
          />
          <DisableAccountDialog
            account={disabling}
            onClose={() => setDisabling(null)}
            onDone={onDisabled}
            onCloseAutoFocus={restoreFocus}
          />
        </>
      )}
    </div>
  );
}
