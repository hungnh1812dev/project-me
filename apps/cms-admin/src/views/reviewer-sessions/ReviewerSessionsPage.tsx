import { lazy, Suspense, useId, useState } from 'react';
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormAlert,
  Label,
  SortableSheet,
  Switch,
  type SheetColumn,
} from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useClampedPage } from '@components/useClampedPage';
import { useTablePaging } from '@components/useTablePaging';
import { useScreenText, type ScreenText } from '@config/locales';
import { isForbidden, toAccessError, useCallerAccess } from '@features/access';
import type { ReviewerSession } from '@features/reviewer/Reviewer.api';
import {
  REVIEWER_NOTE_TOOLS,
  REVIEWER_SESSIONS_PAGE_SIZE,
  REVIEWER_SETTINGS_SUBJECT,
} from '@features/reviewer/Reviewer.constants';
import {
  isReviewerFeatureOff,
  REVIEWER_QUERY_KEYS,
  useReviewerEnabledQuery,
  useReviewerSessionsQuery,
} from '@features/reviewer/Reviewer.queries';
import { useReviewerApi } from '@features/reviewer/ReviewerApi.context';
import { formatDateTime } from '@lib/DateFormat.rules';
import { useMutation, useQueryClient } from '@tanstack/react-query';

type ReviewerCopy = ScreenText<'reviewer'>['reviewer'];

// Tiptap is the heaviest dependency; load it only when a note renders.
const RichtextView = lazy(() =>
  import('@abyss/form-commons/richtext-input').then((module) => ({
    default: module.RichtextView,
  })),
);

const SEAT_CLASS = {
  held: 'bg-success-soft text-success-strong',
  released: 'bg-muted text-muted-foreground',
} as const;

/** `/reviewer` (owner): the on/off switch and who asked for access. */
export function ReviewerSessionsPage() {
  const copy = useScreenText('reviewer').reviewer;
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(
    REVIEWER_SESSIONS_PAGE_SIZE,
  );
  const sessions = useReviewerSessionsQuery(page, pageSize);
  const enabled = useReviewerEnabledQuery();

  useClampedPage(page, setPage, sessions.data?.meta);

  const rows = sessions.data?.data ?? [];

  if (isReviewerFeatureOff(enabled.error) || isReviewerFeatureOff(sessions.error)) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <PageHeader title={copy.title} description={copy.description} />
        <div className="grid justify-items-start gap-1">
          <p className="m-0 font-medium">{copy.featureOff.title}</p>
          <p className="m-0 max-w-prose text-sm text-muted-foreground">{copy.featureOff.hint}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title={copy.title} description={copy.description} />
      <AccessSwitch />
      {sessions.data === undefined ? null : (
        <p className="m-0 text-sm text-muted-foreground tabular-nums">
          {copy.seats(sessions.data.meta.seatsInUse, sessions.data.meta.maxSeats)}
        </p>
      )}
      {sessions.isPending ? (
        <TableSkeleton label={copy.loading} />
      ) : sessions.isError ? (
        isForbidden(sessions.error) ? (
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={copy.loadFailed}
            isRetrying={sessions.isFetching}
            onRetry={() => void sessions.refetch()}
          />
        )
      ) : rows.length === 0 ? (
        <div className="grid justify-items-start gap-1">
          <p className="m-0 font-medium">{copy.empty}</p>
          <p className="m-0 text-sm text-muted-foreground">{copy.emptyHint}</p>
        </div>
      ) : (
        <Card padding="flush" className="relative overflow-x-auto">
          <SortableSheet
            className="rounded-none border-0"
            caption={copy.tableLabel}
            columns={sessionColumnsOf(copy)}
            rows={rows}
            getRowId={(session) => session.id}
            getRowLabel={(session) => formatDateTime(session.createdAt)}
          />
          {sessions.data === undefined ? null : (
            <Pagination
              meta={sessions.data.meta}
              count={rows.length}
              onPage={setPage}
              copy={copy.pagination}
              sizes={sizes}
              onPageSize={setPageSize}
            />
          )}
        </Card>
      )}
    </div>
  );
}

/** The note is sanitised HTML shown through `RichtextView`; every other visitor string is text. */
const sessionColumnsOf = (copy: ReviewerCopy): readonly SheetColumn<ReviewerSession>[] => [
  {
    key: 'note',
    header: copy.columns.note,
    rowHeader: true,
    renderCell: (session) => <SessionNote session={session} copy={copy} />,
  },
  {
    key: 'browser',
    header: copy.columns.browser,
    renderCell: (session) => (
      <span className="line-clamp-2 max-w-48 break-words" title={session.userAgent ?? undefined}>
        {session.userAgent ?? copy.noBrowser}
      </span>
    ),
  },
  {
    key: 'started',
    header: copy.columns.started,
    renderCell: (session) => (
      <span className="tabular-nums">{formatDateTime(session.createdAt)}</span>
    ),
  },
  {
    key: 'ended',
    header: copy.columns.ended,
    renderCell: (session) =>
      session.endedAt === null ? (
        <>
          <span>{copy.stillOpen}</span>
          <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
            {copy.until(formatDateTime(session.expiresAt))}
          </span>
        </>
      ) : (
        <span className="tabular-nums">{formatDateTime(session.endedAt)}</span>
      ),
  },
  {
    key: 'seat',
    header: copy.columns.seat,
    renderCell: (session) => {
      const seat = session.holdsSeat ? 'held' : 'released';
      return (
        <span
          className={`inline-block rounded-sm px-2 py-0.5 text-xs font-medium ${SEAT_CLASS[seat]}`}
        >
          {copy.seat[seat]}
        </span>
      );
    },
  },
];

function SessionNote({ session, copy }: { session: ReviewerSession; copy: ReviewerCopy }) {
  const legacyLines = [
    [copy.legacy.role, session.visitorRole],
    [copy.legacy.purposes, session.purposeTags.join(', ')],
    [copy.legacy.notes, session.notes],
  ].filter((line): line is [string, string] => line[1] !== null && line[1] !== '');

  return (
    <div
      id={`session-${session.id}`}
      className="grid max-w-80 min-w-0 grid-cols-[minmax(0,1fr)] gap-1 [overflow-wrap:anywhere]"
    >
      {session.note === null || session.note === '' ? (
        legacyLines.length === 0 ? (
          <span className="text-muted-foreground">{copy.noNote}</span>
        ) : (
          legacyLines.map(([label, value]) => (
            <p key={label} className="m-0 whitespace-pre-wrap">
              <span className="text-muted-foreground">{label}: </span>
              {value}
            </p>
          ))
        )
      ) : (
        <Suspense
          fallback={<div aria-busy="true" className="h-10 animate-pulse rounded-md bg-muted" />}
        >
          <RichtextView html={session.note} label={copy.noteLabel} tools={REVIEWER_NOTE_TOOLS} />
        </Suspense>
      )}
    </div>
  );
}

/** The owner's toggle. Switching off asks first: it ends live sessions. */
function AccessSwitch() {
  const copy = useScreenText('reviewer').reviewer;
  const access = useScreenText('access');
  const api = useReviewerApi();
  const queryClient = useQueryClient();
  const caller = useCallerAccess();
  const enabled = useReviewerEnabledQuery();
  const labelId = useId();
  const [confirmOff, setConfirmOff] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const canChange = caller.isReady && caller.can(REVIEWER_SETTINGS_SUBJECT, 'update');

  const change = useMutation({
    mutationFn: api.setEnabled,
    onSuccess: async (next) => {
      setConfirmOff(false);
      setFailed(null);
      queryClient.setQueryData(REVIEWER_QUERY_KEYS.enabled, next);
      // Switching off ends sessions, so the log's "Active" column changed.
      await queryClient.invalidateQueries({
        queryKey: REVIEWER_QUERY_KEYS.sessions,
      });
    },
    onError: (cause) => {
      setConfirmOff(false);
      setFailed(isForbidden(cause) ? copy.forbidden : toAccessError(cause, access).message);
    },
  });

  if (enabled.isPending) {
    return <p className="m-0 text-sm text-muted-foreground">{copy.switch.loading}</p>;
  }
  if (enabled.isError) {
    return (
      <LoadError
        message={copy.switch.loadFailed}
        isRetrying={enabled.isFetching}
        onRetry={() => void enabled.refetch()}
      />
    );
  }

  const isOn = enabled.data;
  return (
    <Card asChild padding="compact" className="grid gap-3">
      <section>
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-1">
            <Label id={labelId} htmlFor={`${labelId}-switch`}>
              {copy.switch.label}
            </Label>
            <p className="m-0 text-sm text-muted-foreground">
              {isOn ? copy.switch.onHint : copy.switch.offHint}
            </p>
          </div>
          <Switch
            id={`${labelId}-switch`}
            checked={isOn}
            disabled={!canChange || change.isPending}
            onCheckedChange={(next) => {
              setFailed(null);
              if (next) change.mutate(true);
              else setConfirmOff(true);
            }}
          />
        </div>
        {failed === null ? null : <FormAlert tone="error">{failed}</FormAlert>}
        <Dialog
          open={confirmOff}
          onOpenChange={(next) => {
            if (!next && !change.isPending) setConfirmOff(false);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{copy.confirmOff.title}</DialogTitle>
              <DialogDescription>{copy.confirmOff.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" disabled={change.isPending}>
                  {copy.confirmOff.cancel}
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                loading={change.isPending}
                onClick={() => change.mutate(false)}
              >
                {copy.confirmOff.submit}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    </Card>
  );
}
