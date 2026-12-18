import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';

import type { ReviewerApi } from './Reviewer.api';
import {
  markReviewerEntryClosed,
  REVIEWER_QUERY_KEYS,
  useReviewerAccessQuery,
} from './Reviewer.queries';
import { ReviewerApiProvider } from './ReviewerApi.context';

function failedWith(status: number): AxiosError {
  const response = { status, data: {}, headers: {} } as AxiosResponse;
  return new AxiosError('failed', AxiosError.ERR_BAD_REQUEST, undefined, undefined, response);
}

function setup(getStatus: ReviewerApi['getStatus'], client = new QueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ReviewerApiProvider api={{ getStatus } as ReviewerApi}>{children}</ReviewerApiProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useReviewerAccessQuery(), { wrapper });
}

describe('useReviewerAccessQuery', () => {
  it('is open when the status says an entry can succeed', async () => {
    const getStatus = vi.fn<ReviewerApi['getStatus']>().mockResolvedValue({
      enabled: true,
      isOpen: true,
    });
    const { result } = setup(getStatus);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isOpen).toBe(true);
  });

  it('is closed when the switch is on but entry is not possible', async () => {
    const getStatus = vi.fn<ReviewerApi['getStatus']>().mockResolvedValue({
      enabled: true,
      isOpen: false,
    });
    const { result } = setup(getStatus);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isOpen).toBe(false);
  });

  it('is closed on a 404 and does not retry a 4xx', async () => {
    const getStatus = vi.fn<ReviewerApi['getStatus']>().mockRejectedValue(failedWith(404));
    const { result } = setup(getStatus);
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isOpen).toBe(false);
    expect(getStatus).toHaveBeenCalledTimes(1);
  });
});

describe('the kept entry status', () => {
  const OPEN = { enabled: true, isOpen: true };

  it('sends one request for two mounts within the read cache length', async () => {
    const getStatus = vi.fn<ReviewerApi['getStatus']>().mockResolvedValue(OPEN);
    const client = new QueryClient();
    const first = setup(getStatus, client);
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();
    const second = setup(getStatus, client);
    expect(second.result.current.isOpen).toBe(true);
    expect(getStatus).toHaveBeenCalledTimes(1);
  });

  it('hides the entry at once when marked closed, then asks again on the next visit', async () => {
    const getStatus = vi.fn<ReviewerApi['getStatus']>().mockResolvedValue(OPEN);
    const client = new QueryClient();
    const first = setup(getStatus, client);
    await waitFor(() => expect(first.result.current.isOpen).toBe(true));

    act(() => markReviewerEntryClosed(client));
    await waitFor(() => expect(first.result.current.isOpen).toBe(false));
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(REVIEWER_QUERY_KEYS.access)?.isInvalidated).toBe(true);

    first.unmount();
    setup(getStatus, client);
    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(2));
  });
});
