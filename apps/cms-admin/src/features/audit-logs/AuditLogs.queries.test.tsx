import type { ReactNode } from 'react';
import { APP_ROUTES } from '@config/App.routes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';

import type { AuditLogsApi, AuditLogsPage, SignInSummaryPage } from './AuditLogs.api';
import {
  auditLogParamsOf,
  EMPTY_AUDIT_LOG_FILTER,
  useAuditLogs,
  useAuditLogsNavItems,
  useSignInSummary,
  type AuditLogFilter,
} from './AuditLogs.queries';
import { AuditLogsApiProvider } from './AuditLogsApi.context';

const caller = vi.hoisted(() => ({ isOwner: true }));
vi.mock('../access', () => ({ useCallerAccess: () => caller }));

const NO_FILTER: AuditLogFilter = EMPTY_AUDIT_LOG_FILTER;
const EMPTY_PAGE: AuditLogsPage = {
  data: [],
  meta: { page: 1, pageSize: 20, total: 0, oldestAt: null },
};

const PAGE_SIZE = 20;

const EMPTY_SUMMARY: SignInSummaryPage = { data: [], meta: { page: 1, pageSize: 20, total: 0 } };

function wrapperOf(api: Partial<AuditLogsApi>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuditLogsApiProvider
        api={{
          list: vi.fn<AuditLogsApi['list']>(),
          signIns: vi.fn<AuditLogsApi['signIns']>(),
          purge: vi.fn<AuditLogsApi['purge']>(),
          activityStats: vi.fn<AuditLogsApi['activityStats']>(),
          signInStats: vi.fn<AuditLogsApi['signInStats']>(),
          ...api,
        }}
      >
        {children}
      </AuditLogsApiProvider>
    </QueryClientProvider>
  );
}

function setup(list: AuditLogsApi['list'], filter: AuditLogFilter = NO_FILTER) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuditLogsApiProvider
        api={{
          list,
          signIns: vi.fn<AuditLogsApi['signIns']>(),
          purge: vi.fn<AuditLogsApi['purge']>(),
          activityStats: vi.fn<AuditLogsApi['activityStats']>(),
          signInStats: vi.fn<AuditLogsApi['signInStats']>(),
        }}
      >
        {children}
      </AuditLogsApiProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useAuditLogs(filter, PAGE_SIZE), { wrapper });
}

describe('auditLogParamsOf', () => {
  it('sends only the page and size when no filter is set', () => {
    expect(auditLogParamsOf(NO_FILTER, PAGE_SIZE)).toEqual({ page: 1, pageSize: 20 });
  });

  it('sends the six SA-14 filters under the names the API gives', () => {
    const ipHash = 'a'.repeat(64);
    expect(
      auditLogParamsOf(
        {
          ...NO_FILTER,
          origin: 'web',
          authMethod: 'password_totp',
          failuresOnly: true,
          requestId: 'req-1',
          ipHash,
          accountId: 'acc_1',
        },
        PAGE_SIZE,
      ),
    ).toEqual({
      page: 1,
      pageSize: 20,
      origin: 'web',
      authMethod: 'password_totp',
      failuresOnly: true,
      requestId: 'req-1',
      ipHash,
      accountId: 'acc_1',
    });
  });

  it('turns a local date-time into an ISO instant', () => {
    const params = auditLogParamsOf(
      {
        ...NO_FILTER,
        from: '2026-12-01T08:30',
        to: '2026-12-02T17:00',
      },
      PAGE_SIZE,
    );
    expect(params.from).toBe(new Date('2026-12-01T08:30').toISOString());
    expect(params.to).toBe(new Date('2026-12-02T17:00').toISOString());
  });

  it('leaves out an unreadable date-time', () => {
    expect(auditLogParamsOf({ ...NO_FILTER, from: 'not a date' }, PAGE_SIZE)).not.toHaveProperty(
      'from',
    );
  });

  it('sends the action, the page and reviewerOnly only while set', () => {
    expect(
      auditLogParamsOf(
        { ...NO_FILTER, page: 3, action: 'role.created', reviewerOnly: true },
        PAGE_SIZE,
      ),
    ).toEqual({ page: 3, pageSize: 20, action: 'role.created', reviewerOnly: true });
  });

  it('sends the page size it is given', () => {
    expect(auditLogParamsOf(NO_FILTER, 50)).toEqual({ page: 1, pageSize: 50 });
  });
});

describe('useAuditLogs', () => {
  afterEach(() => {
    caller.isOwner = true;
  });

  it('asks the API with the filter as parameters', async () => {
    const list = vi.fn<AuditLogsApi['list']>().mockResolvedValue(EMPTY_PAGE);
    const { result } = setup(list, { ...NO_FILTER, action: 'auth.logout' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 20, action: 'auth.logout' });
  });

  it('sends no request for a caller that is not the owner', async () => {
    caller.isOwner = false;
    const list = vi.fn<AuditLogsApi['list']>().mockResolvedValue(EMPTY_PAGE);
    setup(list);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(list).not.toHaveBeenCalled();
  });
});

describe('useSignInSummary', () => {
  afterEach(() => {
    caller.isOwner = true;
  });

  it('asks for the page and the time range only, as ISO', async () => {
    const signIns = vi.fn<AuditLogsApi['signIns']>().mockResolvedValue(EMPTY_SUMMARY);
    const filter = {
      ...NO_FILTER,
      from: '2026-12-01T00:00',
      action: 'auth.logout',
      accountId: 'acc_1',
    };
    const { result } = renderHook(() => useSignInSummary(filter, PAGE_SIZE), {
      wrapper: wrapperOf({ signIns }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(signIns).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      from: new Date('2026-12-01T00:00').toISOString(),
    });
  });

  it('sends no request for a caller that is not the owner', async () => {
    caller.isOwner = false;
    const signIns = vi.fn<AuditLogsApi['signIns']>().mockResolvedValue(EMPTY_SUMMARY);
    renderHook(() => useSignInSummary(NO_FILTER, PAGE_SIZE), { wrapper: wrapperOf({ signIns }) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(signIns).not.toHaveBeenCalled();
  });
});

describe('useAuditLogsNavItems', () => {
  afterEach(() => {
    caller.isOwner = true;
  });

  it('gives the owner the System settings item', () => {
    const { result } = renderHook(() => useAuditLogsNavItems());
    expect(result.current.items).toEqual([
      expect.objectContaining({ path: APP_ROUTES.AUDIT_LOGS, section: 'systemSettings' }),
    ]);
  });

  it('gives any other account no item', () => {
    caller.isOwner = false;
    const { result } = renderHook(() => useAuditLogsNavItems());
    expect(result.current.items).toEqual([]);
  });
});
