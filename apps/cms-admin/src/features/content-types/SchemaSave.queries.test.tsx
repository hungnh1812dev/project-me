import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { schemaSaveFailureOf, type ContentTypesApi } from './ContentTypes.api';
import { ContentTypesApiProvider } from './ContentTypesApi.context';
import { useSaveSchema, useSchemaSaveStatus } from './SchemaSave.queries';

function failedWith(status: number, data: unknown): AxiosError {
  const response = { status, data, headers: {} } as AxiosResponse;
  return new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, response);
}

function wrapperFor(api: Partial<ContentTypesApi>) {
  const client = new QueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ContentTypesApiProvider api={api as ContentTypesApi}>{children}</ContentTypesApiProvider>
    </QueryClientProvider>
  );
}

describe('useSchemaSaveStatus', () => {
  it('reads a 200 status', async () => {
    const getSchemaSaveStatus = vi
      .fn<ContentTypesApi['getSchemaSaveStatus']>()
      .mockResolvedValue({ enabled: true });
    const { result } = renderHook(() => useSchemaSaveStatus(), {
      wrapper: wrapperFor({ getSchemaSaveStatus }),
    });
    await waitFor(() => expect(result.current.isEnabled).toBe(true));
  });

  it('is off after a failure and asks once without retry', async () => {
    const getSchemaSaveStatus = vi
      .fn<ContentTypesApi['getSchemaSaveStatus']>()
      .mockRejectedValue(failedWith(500, {}));
    const { result } = renderHook(() => useSchemaSaveStatus(), {
      wrapper: wrapperFor({ getSchemaSaveStatus }),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isEnabled).toBe(false);
    expect(getSchemaSaveStatus).toHaveBeenCalledTimes(1);
  });
});

describe('useSaveSchema', () => {
  it('does not retry a failed save', async () => {
    const saveSchema = vi
      .fn<ContentTypesApi['saveSchema']>()
      .mockRejectedValue(failedWith(503, {}));
    const { result } = renderHook(() => useSaveSchema(), { wrapper: wrapperFor({ saveSchema }) });
    result.current.mutate({ definition: {}, mode: 'create' });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(saveSchema).toHaveBeenCalledTimes(1);
  });

  it('is pending while the call runs', async () => {
    const saveSchema = vi
      .fn<ContentTypesApi['saveSchema']>()
      .mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useSaveSchema(), { wrapper: wrapperFor({ saveSchema }) });
    result.current.mutate({ definition: {}, mode: 'update' });
    await waitFor(() => expect(result.current.isPending).toBe(true));
  });
});

describe('schemaSaveFailureOf', () => {
  it('reads the code and the errors of a 422', () => {
    const errors = [{ path: ['slug'], rule: 'slug', message: 'Bad' }];
    const error = failedWith(422, { errorCode: 'SCHEMA_INVALID', details: { errors } });
    expect(schemaSaveFailureOf(error)).toEqual({
      status: 422,
      code: 'SCHEMA_INVALID',
      errors,
      changes: [],
    });
  });

  it('reads the changes of a destructive refusal', () => {
    const changes = [{ kind: 'drop-column' }];
    const error = failedWith(409, { errorCode: 'SCHEMA_SAVE_DESTRUCTIVE', details: { changes } });
    expect(schemaSaveFailureOf(error)).toMatchObject({ code: 'SCHEMA_SAVE_DESTRUCTIVE', changes });
  });

  it('gives no code for a network failure or an unknown code', () => {
    expect(schemaSaveFailureOf(new AxiosError('down')).code).toBeUndefined();
    expect(schemaSaveFailureOf(failedWith(400, { errorCode: 'OTHER' })).code).toBeUndefined();
  });
});
