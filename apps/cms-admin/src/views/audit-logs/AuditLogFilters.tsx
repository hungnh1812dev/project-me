import { useId } from 'react';
import { Button, DateTimePicker, Label, NativeSelect, Switch } from '@abyss/form-commons';
import { type AuditLogFilter } from '@features/audit-logs/AuditLogs.queries';
import { FormProvider, useForm } from 'react-hook-form';

import { actionTextOf, type AuditLogsCopy } from './AuditLogsTable';

const FIRST_PAGE = 1;
const QUERY_KEYS = {
  page: 'page',
  from: 'from',
  to: 'to',
  action: 'action',
  reviewerOnly: 'reviewer',
} as const;
const REVIEWER_ONLY_ON = '1';

export function readFilter(
  params: URLSearchParams,
  knownActions: readonly string[],
): AuditLogFilter {
  const page = Number(params.get(QUERY_KEYS.page));
  const action = params.get(QUERY_KEYS.action) ?? '';
  return {
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
    from: params.get(QUERY_KEYS.from) ?? '',
    to: params.get(QUERY_KEYS.to) ?? '',
    action: knownActions.includes(action) ? action : '',
    reviewerOnly: params.get(QUERY_KEYS.reviewerOnly) === REVIEWER_ONLY_ON,
  };
}

/** Writes only the values that differ from their defaults, so a reload keeps the filters. */
export function writeFilter(filter: AuditLogFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.page !== FIRST_PAGE) params.set(QUERY_KEYS.page, String(filter.page));
  if (filter.from !== '') params.set(QUERY_KEYS.from, filter.from);
  if (filter.to !== '') params.set(QUERY_KEYS.to, filter.to);
  if (filter.action !== '') params.set(QUERY_KEYS.action, filter.action);
  if (filter.reviewerOnly) params.set(QUERY_KEYS.reviewerOnly, REVIEWER_ONLY_ON);
  return params;
}

/** A filter change always returns to the first page. */
export function writeChangedFilter(filter: AuditLogFilter, patch: Partial<AuditLogFilter>) {
  return writeFilter({ ...filter, page: FIRST_PAGE, ...patch });
}

export function isFiltered(filter: AuditLogFilter): boolean {
  return filter.from !== '' || filter.to !== '' || filter.action !== '' || filter.reviewerOnly;
}

export function AuditLogFilters({
  filter,
  knownActions,
  copy,
  onChange,
}: {
  filter: AuditLogFilter;
  knownActions: readonly string[];
  copy: AuditLogsCopy;
  onChange: (patch: Partial<AuditLogFilter>) => void;
}) {
  const labels = copy.filters;
  const switchId = useId();
  const form = useForm({ values: { from: filter.from, to: filter.to } });

  return (
    <search aria-label={labels.label} className="flex flex-wrap items-end gap-3">
      <FormProvider {...form}>
        <DateTimePicker
          name="from"
          label={labels.from}
          max={filter.to === '' ? undefined : filter.to}
          onChange={(event) => onChange({ from: event.target.value })}
        />
        <DateTimePicker
          name="to"
          label={labels.to}
          min={filter.from === '' ? undefined : filter.from}
          onChange={(event) => onChange({ to: event.target.value })}
        />
      </FormProvider>
      <label className="grid min-w-48 gap-1 text-sm font-medium">
        {labels.action}
        <NativeSelect
          name="action"
          value={filter.action}
          onChange={(event) => onChange({ action: event.target.value })}
        >
          <option value="">{labels.anyAction}</option>
          {knownActions.map((action) => (
            <option key={action} value={action}>
              {actionTextOf(action, copy)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="flex items-center gap-2 pb-2">
        <Switch
          id={switchId}
          checked={filter.reviewerOnly}
          onCheckedChange={(next) => onChange({ reviewerOnly: next })}
        />
        <Label htmlFor={switchId}>{labels.reviewerOnly}</Label>
      </div>
      {isFiltered(filter) ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onChange({ from: '', to: '', action: '', reviewerOnly: false })}
        >
          {labels.clear}
        </Button>
      ) : null}
    </search>
  );
}
