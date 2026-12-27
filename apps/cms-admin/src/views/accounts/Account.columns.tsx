import { Button, type SheetColumn } from '@abyss/form-commons';
import { Chip, type ChipTone } from '@components/Chip';
import type { ScreenText } from '@config/locales';
import type { Account, ReviewerAccount } from '@features/access/api/Access.api';
import { formatDate } from '@lib/DateFormat.rules';

import { AccountRowActions } from './AccountRowActions';

const STATUS_TONE: Record<Account['status'], ChipTone> = {
  invited: 'info',
  active: 'success',
  disabled: 'neutral',
};

interface AccountColumnsOptions {
  currentUserId: string | undefined;
  showActions: boolean;
  canEnable: boolean;
  canResend: boolean;
  text: ScreenText<'access'>;
  onDisable: (account: Account, opener: HTMLElement) => void;
}

/** The actions column exists only for actors who may invite or disable. */
export function accountColumns({
  currentUserId,
  showActions,
  canEnable,
  canResend,
  text,
  onDisable,
}: AccountColumnsOptions): SheetColumn<Account>[] {
  const copy = text.access.accounts;
  const actionsColumn: SheetColumn<Account> = {
    key: 'actions',
    header: <span className="sr-only">{copy.columns.actions}</span>,
    align: 'right',
    renderCell: (account) => (
      <>
        <AccountRowActions account={account} canEnable={canEnable} canResend={canResend} />
        {canEnable && account.manageable && account.status !== 'disabled' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={copy.disableLabel(account.displayName)}
            onClick={(event) => onDisable(account, event.currentTarget)}
          >
            {copy.disable}
          </Button>
        ) : null}
      </>
    ),
  };

  return [
    {
      key: 'name',
      header: copy.columns.name,
      rowHeader: true,
      renderCell: (account) => (
        <>
          <span className="font-semibold text-foreground">{account.displayName}</span>
          {account.id === currentUserId ? (
            <span className="ml-2">
              <Chip>{copy.you}</Chip>
            </span>
          ) : null}
          <span className="block text-xs font-normal text-muted-foreground">{account.email}</span>
        </>
      ),
    },
    {
      key: 'role',
      header: copy.columns.role,
      renderCell: (account) => <Chip>{account.role.name}</Chip>,
    },
    {
      key: 'status',
      header: copy.columns.status,
      renderCell: (account) => (
        <Chip tone={STATUS_TONE[account.status]}>{copy.status[account.status]}</Chip>
      ),
    },
    {
      key: 'twoFactor',
      header: copy.columns.twoFactor,
      renderCell: (account) => (account.twoFactorEnabled ? copy.twoFactorOn : copy.twoFactorOff),
    },
    {
      key: 'created',
      noWrap: true,
      header: copy.columns.created,
      renderCell: (account) => (
        <span className="tabular-nums">{formatDate(account.createdAt)}</span>
      ),
    },
    ...(showActions ? [actionsColumn] : []),
  ];
}

/** What a reviewer sees: name, role, status and date; no e-mail, no two-factor, no actions. */
export function reviewerAccountColumns(text: ScreenText<'access'>): SheetColumn<ReviewerAccount>[] {
  const copy = text.access.accounts;
  return [
    {
      key: 'name',
      header: copy.columns.name,
      rowHeader: true,
      renderCell: (account) => (
        <span className="font-semibold text-foreground">{account.displayName}</span>
      ),
    },
    {
      key: 'role',
      header: copy.columns.role,
      renderCell: (account) => <Chip>{account.roleName}</Chip>,
    },
    {
      key: 'status',
      header: copy.columns.status,
      renderCell: (account) => (
        <Chip tone={STATUS_TONE[account.status]}>{copy.status[account.status]}</Chip>
      ),
    },
    {
      key: 'created',
      noWrap: true,
      header: copy.columns.created,
      renderCell: (account) => (
        <span className="tabular-nums">{formatDate(account.createdAt)}</span>
      ),
    },
  ];
}
