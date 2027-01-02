import { useId, useState } from 'react';
import { Button, DateTimePicker, Input, Label, NativeSelect, Switch } from '@abyss/form-commons';
import {
  AUDIT_ACTOR_TYPES,
  AUDIT_IP_HASH_PATTERN,
  AUDIT_REQUEST_ID_PATTERN,
  AUDIT_REVIEWER_SESSION_ID_PATTERN,
  type AuditActorType,
} from '@features/audit-logs/AuditLogs.api';
import {
  EMPTY_AUDIT_LOG_FILTER,
  type AuditLogFilter,
} from '@features/audit-logs/AuditLogs.queries';
import { FormProvider, useForm } from 'react-hook-form';

import { actionTextOf, methodTextOf, originTextOf, type AuditLogsCopy } from './AuditLogsTable';

const FIRST_PAGE = 1;
const QUERY_KEYS = {
  page: 'page',
  from: 'from',
  to: 'to',
  action: 'action',
  actorType: 'actor',
  reviewerOnly: 'reviewer',
  reviewerSessionId: 'session',
  origin: 'origin',
  authMethod: 'method',
  failuresOnly: 'failures',
  requestId: 'request',
  ipHash: 'ip',
  accountId: 'account',
} as const;
const SWITCH_ON = '1';

/** The values the selects offer; a URL value outside them is dropped. */
export interface KnownFilterValues {
  actions: readonly string[];
  origins: readonly string[];
  methods: readonly string[];
}

const knownOrEmpty = (value: string | null, known: readonly string[]) =>
  value !== null && known.includes(value) ? value : '';

const actorTypeOrEmpty = (value: string | null): AuditActorType | '' =>
  AUDIT_ACTOR_TYPES.find((type) => type === value) ?? '';

const matchingOrEmpty = (value: string | null, pattern: RegExp) =>
  value !== null && pattern.test(value) ? value : '';

export function readFilter(params: URLSearchParams, known: KnownFilterValues): AuditLogFilter {
  const page = Number(params.get(QUERY_KEYS.page));
  return {
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
    from: params.get(QUERY_KEYS.from) ?? '',
    to: params.get(QUERY_KEYS.to) ?? '',
    action: knownOrEmpty(params.get(QUERY_KEYS.action), known.actions),
    actorType: actorTypeOrEmpty(params.get(QUERY_KEYS.actorType)),
    reviewerOnly: params.get(QUERY_KEYS.reviewerOnly) === SWITCH_ON,
    reviewerSessionId: matchingOrEmpty(
      params.get(QUERY_KEYS.reviewerSessionId),
      AUDIT_REVIEWER_SESSION_ID_PATTERN,
    ),
    origin: knownOrEmpty(params.get(QUERY_KEYS.origin), known.origins),
    authMethod: knownOrEmpty(params.get(QUERY_KEYS.authMethod), known.methods),
    failuresOnly: params.get(QUERY_KEYS.failuresOnly) === SWITCH_ON,
    requestId: matchingOrEmpty(params.get(QUERY_KEYS.requestId), AUDIT_REQUEST_ID_PATTERN),
    ipHash: matchingOrEmpty(params.get(QUERY_KEYS.ipHash), AUDIT_IP_HASH_PATTERN),
    accountId: params.get(QUERY_KEYS.accountId) ?? '',
  };
}

/** Writes only the values that differ from their defaults, so a reload keeps the filters. */
export function writeFilter(filter: AuditLogFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.page !== FIRST_PAGE) params.set(QUERY_KEYS.page, String(filter.page));
  if (filter.from !== '') params.set(QUERY_KEYS.from, filter.from);
  if (filter.to !== '') params.set(QUERY_KEYS.to, filter.to);
  if (filter.action !== '') params.set(QUERY_KEYS.action, filter.action);
  if (filter.actorType !== '') params.set(QUERY_KEYS.actorType, filter.actorType);
  if (filter.reviewerOnly) params.set(QUERY_KEYS.reviewerOnly, SWITCH_ON);
  if (filter.reviewerSessionId !== '') {
    params.set(QUERY_KEYS.reviewerSessionId, filter.reviewerSessionId);
  }
  if (filter.origin !== '') params.set(QUERY_KEYS.origin, filter.origin);
  if (filter.authMethod !== '') params.set(QUERY_KEYS.authMethod, filter.authMethod);
  if (filter.failuresOnly) params.set(QUERY_KEYS.failuresOnly, SWITCH_ON);
  if (filter.requestId !== '') params.set(QUERY_KEYS.requestId, filter.requestId);
  if (filter.ipHash !== '') params.set(QUERY_KEYS.ipHash, filter.ipHash);
  if (filter.accountId !== '') params.set(QUERY_KEYS.accountId, filter.accountId);
  return params;
}

/** A filter change always returns to the first page. */
export function writeChangedFilter(filter: AuditLogFilter, patch: Partial<AuditLogFilter>) {
  return writeFilter({ ...filter, page: FIRST_PAGE, ...patch });
}

export function isFiltered(filter: AuditLogFilter): boolean {
  return (Object.keys(EMPTY_AUDIT_LOG_FILTER) as (keyof AuditLogFilter)[]).some(
    (key) => key !== 'page' && filter[key] !== EMPTY_AUDIT_LOG_FILTER[key],
  );
}

/** An exact-match text filter: it applies on Enter or when the field loses focus, and only when well formed. */
function ExactTextFilter({
  label,
  hint,
  invalidText,
  pattern,
  value,
  onCommit,
}: {
  label: string;
  hint: string;
  invalidText: string;
  pattern: RegExp;
  value: string;
  onCommit: (next: string) => void;
}) {
  const inputId = useId();
  const messageId = useId();
  const [draft, setDraft] = useState(value);
  const [syncedValue, setSyncedValue] = useState(value);
  const [isInvalid, setIsInvalid] = useState(false);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setDraft(value);
    setIsInvalid(false);
  }

  const commit = () => {
    const next = draft.trim();
    if (next !== '' && !pattern.test(next)) {
      setIsInvalid(true);
      return;
    }
    setIsInvalid(false);
    setDraft(next);
    if (next !== value) onCommit(next);
  };

  return (
    <div className="grid min-w-48 gap-1 text-sm">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        id={inputId}
        name={inputId}
        value={draft}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        aria-invalid={isInvalid}
        aria-describedby={messageId}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      <span
        id={messageId}
        className={isInvalid ? 'text-destructive-strong' : 'text-muted-foreground'}
      >
        {isInvalid ? invalidText : hint}
      </span>
    </div>
  );
}

export function AuditLogFilters({
  filter,
  known,
  copy,
  onChange,
}: {
  filter: AuditLogFilter;
  known: KnownFilterValues;
  copy: AuditLogsCopy;
  onChange: (patch: Partial<AuditLogFilter>) => void;
}) {
  const labels = copy.filters;
  const switchId = useId();
  const failuresSwitchId = useId();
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
          {known.actions.map((action) => (
            <option key={action} value={action}>
              {actionTextOf(action, copy)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid min-w-40 gap-1 text-sm font-medium">
        {labels.actorType}
        <NativeSelect
          name="actorType"
          value={filter.actorType}
          onChange={(event) => onChange({ actorType: actorTypeOrEmpty(event.target.value) })}
        >
          <option value="">{labels.anyActorType}</option>
          {AUDIT_ACTOR_TYPES.map((type) => (
            <option key={type} value={type}>
              {copy.actorTypes[type]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid min-w-40 gap-1 text-sm font-medium">
        {labels.origin}
        <NativeSelect
          name="origin"
          value={filter.origin}
          onChange={(event) => onChange({ origin: event.target.value })}
        >
          <option value="">{labels.anyOrigin}</option>
          {known.origins.map((origin) => (
            <option key={origin} value={origin}>
              {originTextOf(origin, copy)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid min-w-48 gap-1 text-sm font-medium">
        {labels.method}
        <NativeSelect
          name="authMethod"
          value={filter.authMethod}
          onChange={(event) => onChange({ authMethod: event.target.value })}
        >
          <option value="">{labels.anyMethod}</option>
          {known.methods.map((method) => (
            <option key={method} value={method}>
              {methodTextOf(method, copy)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <ExactTextFilter
        label={labels.requestId}
        hint={labels.requestIdHint}
        invalidText={labels.requestIdInvalid}
        pattern={AUDIT_REQUEST_ID_PATTERN}
        value={filter.requestId}
        onCommit={(requestId) => onChange({ requestId })}
      />
      <ExactTextFilter
        label={labels.ipHash}
        hint={labels.ipHashHint}
        invalidText={labels.ipHashInvalid}
        pattern={AUDIT_IP_HASH_PATTERN}
        value={filter.ipHash}
        onCommit={(ipHash) => onChange({ ipHash })}
      />
      <ExactTextFilter
        label={labels.reviewerSession}
        hint={labels.reviewerSessionHint}
        invalidText={labels.reviewerSessionInvalid}
        pattern={AUDIT_REVIEWER_SESSION_ID_PATTERN}
        value={filter.reviewerSessionId}
        onCommit={(reviewerSessionId) => onChange({ reviewerSessionId })}
      />
      <div className="flex items-center gap-2 pb-2">
        <Switch
          id={failuresSwitchId}
          checked={filter.failuresOnly}
          onCheckedChange={(next) => onChange({ failuresOnly: next })}
        />
        <Label htmlFor={failuresSwitchId}>{labels.failuresOnly}</Label>
      </div>
      <div className="flex items-center gap-2 pb-2">
        <Switch
          id={switchId}
          checked={filter.reviewerOnly}
          onCheckedChange={(next) => onChange({ reviewerOnly: next })}
        />
        <Label htmlFor={switchId}>{labels.reviewerOnly}</Label>
      </div>
      {isFiltered(filter) ? (
        <Button type="button" variant="ghost" onClick={() => onChange(EMPTY_AUDIT_LOG_FILTER)}>
          {labels.clear}
        </Button>
      ) : null}
    </search>
  );
}
