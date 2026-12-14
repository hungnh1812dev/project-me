import { useState } from 'react';
import { Button, Card, FormAlert, SortableSheet, type SheetColumn } from '@abyss/form-commons';
import { EmptyState, LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText, type ScreenText } from '@configs/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import {
  isOwnerBackupsList,
  type BackupFile,
  type BackupsList,
  type ReviewerBackup,
} from '@features/backups/Backups.api';
import {
  isBackupsNotConfigured,
  isBackupsRateLimited,
  useBackupsQuery,
} from '@features/backups/Backups.queries';
import { formatDateTime } from '@utils/DateFormat.rules';

import { DownloadBackupDialog } from './DownloadBackupDialog';

type BackupsCopy = ScreenText<'backups'>['backups'];

const BYTES_PER_STEP = 1024;
const BYTE_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'] as const;
const ENCRYPTED_EXTENSION = '.age';

/** "184.2 MiB": binary units, one decimal from KiB up. */
function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= BYTES_PER_STEP && unit < BYTE_UNITS.length - 1) {
    value /= BYTES_PER_STEP;
    unit += 1;
  }
  const text = value.toLocaleString(undefined, {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  });
  return `${text} ${BYTE_UNITS[unit]}`;
}

/** "2026-10-27 03:00 UTC" from an ISO time, for the tooltip. */
function utcTextOf(iso: string, copy: BackupsCopy): string {
  const minutes = new Date(iso).toISOString().replace('T', ' ');
  return copy.utc(minutes.replace(/:\d{2}\.\d+Z$/, ''));
}

function readColumnsOf<Row extends ReviewerBackup>(copy: BackupsCopy): SheetColumn<Row>[] {
  return [
    {
      key: 'created',
      header: copy.columns.created,
      rowHeader: true,
      renderCell: (backup) => (
        <time
          dateTime={backup.createdAt}
          title={utcTextOf(backup.createdAt, copy)}
          className="tabular-nums"
        >
          {formatDateTime(backup.createdAt)}
        </time>
      ),
    },
    {
      key: 'type',
      header: copy.columns.type,
      renderCell: (backup) => copy.kind[backup.kind],
    },
    {
      key: 'size',
      header: copy.columns.size,
      align: 'right',
      renderCell: (backup) => <span className="tabular-nums">{formatBytes(backup.sizeBytes)}</span>,
    },
  ];
}

function ownerColumnsOf(
  onDownload: (backup: BackupFile) => void,
  copy: BackupsCopy,
): readonly SheetColumn<BackupFile>[] {
  return [
    ...readColumnsOf<BackupFile>(copy),
    {
      key: 'actions',
      header: copy.columns.actions,
      align: 'right',
      renderCell: (backup) => (
        <Button
          type="button"
          size="sm"
          aria-label={copy.download.buttonLabel(backup.fileName)}
          onClick={() => onDownload(backup)}
        >
          {copy.download.button}
        </Button>
      ),
    },
  ];
}

const reviewerBackupRowId = (backup: ReviewerBackup) => `${backup.createdAt}|${backup.kind}`;

function SummaryLine({ meta }: { meta: BackupsList['meta'] | { count: number } }) {
  const copy = useScreenText('backups').backups;
  if (!('totalBytes' in meta)) {
    return (
      <p className="m-0 text-sm text-muted-foreground tabular-nums">
        {copy.summary.count(meta.count)}
      </p>
    );
  }
  const parts = [
    copy.summary.count(meta.count),
    copy.summary.total(formatBytes(meta.totalBytes)),
    ...(meta.latestAt === null ? [] : [copy.summary.latest(formatDateTime(meta.latestAt))]),
  ];
  return <p className="m-0 text-sm text-muted-foreground tabular-nums">{parts.join(' · ')}</p>;
}

/** `/backups`: the nightly dumps; the owner downloads behind password + code, a reader with only `backups: read` (a reviewer) sees kind, date and size. */
export function BackupsPage() {
  const copy = useScreenText('backups').backups;
  const backups = useBackupsQuery();
  const caller = useCallerAccess();
  const canRead = caller.isOwner || (caller.isReady && caller.can('backups', 'read'));
  const [chosen, setChosen] = useState<BackupFile | null>(null);
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const openDownload = (backup: BackupFile) => {
    rememberOpener(document.activeElement);
    setChosen(backup);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title={copy.title} description={copy.description} />
      {!canRead ? (
        <Card>
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        </Card>
      ) : backups.isPending && backups.fetchStatus === 'idle' ? (
        <Card className="grid justify-items-start gap-3">
          <p className="m-0 max-w-prose text-sm text-muted-foreground">{copy.check.hint}</p>
          <Button type="button" onClick={() => void backups.refetch()}>
            {copy.check.button}
          </Button>
        </Card>
      ) : backups.isPending ? (
        <TableSkeleton label={copy.loading} />
      ) : backups.isError ? (
        isBackupsNotConfigured(backups.error) ? (
          <EmptyState title={copy.notConfigured.title} hint={copy.notConfigured.hint} />
        ) : isForbidden(backups.error) ? (
          <Card>
            <FormAlert tone="info">{copy.forbidden}</FormAlert>
          </Card>
        ) : (
          <Card>
            <LoadError
              message={isBackupsRateLimited(backups.error) ? copy.rateLimited : copy.loadFailed}
              isRetrying={backups.isFetching}
              onRetry={() => void backups.refetch()}
            />
          </Card>
        )
      ) : backups.data.data.length === 0 ? (
        <EmptyState title={copy.empty} hint={copy.emptyHint} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SummaryLine meta={backups.data.meta} />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={backups.isFetching}
              onClick={() => void backups.refetch()}
            >
              {copy.check.refresh}
            </Button>
          </div>
          {isOwnerBackupsList(backups.data) ? (
            <>
              {backups.data.meta.isStale ? (
                <FormAlert tone="warning">{copy.stale}</FormAlert>
              ) : null}
              {backups.data.data.some((backup) => backup.fileName.endsWith(ENCRYPTED_EXTENSION)) ? (
                <FormAlert tone="info">{copy.encryptedNote}</FormAlert>
              ) : null}
              <Card padding="flush" className="relative overflow-x-auto shadow-card">
                <SortableSheet
                  className="rounded-none border-0"
                  caption={copy.tableLabel}
                  columns={ownerColumnsOf(openDownload, copy)}
                  rows={backups.data.data}
                  getRowId={(backup) => backup.key}
                  getRowLabel={(backup) => backup.fileName}
                />
              </Card>
            </>
          ) : (
            <Card padding="flush" className="relative overflow-x-auto shadow-card">
              <SortableSheet
                className="rounded-none border-0"
                caption={copy.tableLabel}
                columns={readColumnsOf<ReviewerBackup>(copy)}
                rows={backups.data.data}
                getRowId={reviewerBackupRowId}
                getRowLabel={(backup) => formatDateTime(backup.createdAt)}
              />
            </Card>
          )}
        </>
      )}
      {chosen === null ? null : (
        <DownloadBackupDialog
          backup={chosen}
          onClose={() => setChosen(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </div>
  );
}
