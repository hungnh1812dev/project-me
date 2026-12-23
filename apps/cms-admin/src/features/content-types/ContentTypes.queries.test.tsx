import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosInstance, type AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import {
  createContentTypesApi,
  schemaSaveFailureOf,
  type ContentTypesApi,
} from './ContentTypes.api';
import {
  useLoadSchemaFile,
  useSaveSchema,
  useSchemaFiles,
  useSchemaSaveStatus,
} from './ContentTypes.queries';
import { ContentTypesApiProvider } from './ContentTypesApi.context';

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

describe('saveSchema request', () => {
  const definition = { slug: 'cv_page' };
  const post = vi
    .fn<AxiosInstance['post']>()
    .mockResolvedValue({ data: { files: [], migration: null } });
  const api = createContentTypesApi({ post } as unknown as AxiosInstance);

  it('posts the definition and mode without a confirmation', async () => {
    await api.saveSchema({ definition, mode: 'update' });
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ definition, mode: 'update' });
  });

  it('posts the destructive confirmation with the action and targets', async () => {
    const destructive = { action: 'schema-only' as const, targets: ['cv_page.title'] };
    await api.saveSchema({ definition, mode: 'update', destructive });
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ definition, mode: 'update', destructive });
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
      schemaOnlyAllowed: false,
    });
  });

  it('reads the changes and the schema-only flag of a destructive refusal', () => {
    const changes = [{ target: 'cv_page.title', description: 'Drop title', kind: 'drop-column' }];
    const details = { changes, schemaOnlyAllowed: true };
    const error = failedWith(409, { errorCode: 'SCHEMA_SAVE_DESTRUCTIVE', details });
    expect(schemaSaveFailureOf(error)).toMatchObject({
      code: 'SCHEMA_SAVE_DESTRUCTIVE',
      changes,
      schemaOnlyAllowed: true,
    });
  });

  it('drops malformed changes and treats a non-true flag as false', () => {
    const good = { target: 'a.b', description: 'Drop b', kind: 'drop-column' };
    const details = { changes: [good, { target: 'x' }, 'text', null], schemaOnlyAllowed: 'yes' };
    const error = failedWith(409, { errorCode: 'SCHEMA_SAVE_DESTRUCTIVE', details });
    const failure = schemaSaveFailureOf(error);
    expect(failure.changes).toEqual([good]);
    expect(failure.schemaOnlyAllowed).toBe(false);
  });

  it('gives no changes when details are missing', () => {
    const failure = schemaSaveFailureOf(failedWith(409, { errorCode: 'SCHEMA_SAVE_DESTRUCTIVE' }));
    expect(failure).toMatchObject({ changes: [], schemaOnlyAllowed: false });
  });

  it('gives no code for a network failure or an unknown code', () => {
    expect(schemaSaveFailureOf(new AxiosError('down')).code).toBeUndefined();
    expect(schemaSaveFailureOf(failedWith(400, { errorCode: 'OTHER' })).code).toBeUndefined();
  });
});

describe('schema file calls', () => {
  it('lists the schemas array', async () => {
    const schemas = [{ slug: 'article', displayName: null }];
    const get = vi.fn<AxiosInstance['get']>().mockResolvedValue({ data: { schemas } });
    const api = createContentTypesApi({ get } as unknown as AxiosInstance);
    await expect(api.listSchemaFiles()).resolves.toEqual(schemas);
    expect(get).toHaveBeenCalledWith('/content-types/schema-save/files');
  });

  it('reads the file text unchanged through an encoded slug', async () => {
    const get = vi
      .fn<AxiosInstance['get']>()
      .mockResolvedValue({ data: { slug: 'a/b', json: '{ "x": 1 }\n' } });
    const api = createContentTypesApi({ get } as unknown as AxiosInstance);
    await expect(api.getSchemaFile('a/b')).resolves.toBe('{ "x": 1 }\n');
    expect(get).toHaveBeenCalledWith('/content-types/schema-save/files/a%2Fb');
  });

  it('maps a read failure code', () => {
    const error = failedWith(500, { errorCode: 'SCHEMA_READ_FAILED' });
    expect(schemaSaveFailureOf(error)).toMatchObject({ status: 500, code: 'SCHEMA_READ_FAILED' });
  });
});

describe('useSchemaFiles', () => {
  it('does not fetch while closed and fetches again on each opening', async () => {
    const listSchemaFiles = vi
      .fn<ContentTypesApi['listSchemaFiles']>()
      .mockResolvedValue([{ slug: 'article', displayName: 'Article' }]);
    const wrapper = wrapperFor({ listSchemaFiles });
    const { result, rerender } = renderHook(({ isOpen }) => useSchemaFiles(isOpen), {
      wrapper,
      initialProps: { isOpen: false },
    });
    expect(listSchemaFiles).not.toHaveBeenCalled();
    rerender({ isOpen: true });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    rerender({ isOpen: false });
    rerender({ isOpen: true });
    await waitFor(() => expect(listSchemaFiles).toHaveBeenCalledTimes(2));
  });

  it('fails once without retry and refetches on demand', async () => {
    const listSchemaFiles = vi
      .fn<ContentTypesApi['listSchemaFiles']>()
      .mockRejectedValueOnce(failedWith(500, { errorCode: 'SCHEMA_READ_FAILED' }))
      .mockResolvedValue([]);
    const { result } = renderHook(() => useSchemaFiles(true), {
      wrapper: wrapperFor({ listSchemaFiles }),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(listSchemaFiles).toHaveBeenCalledTimes(1);
    await result.current.refetch();
    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(listSchemaFiles).toHaveBeenCalledTimes(2);
  });
});

describe('useLoadSchemaFile', () => {
  it('returns the text of the chosen file', async () => {
    const getSchemaFile = vi.fn<ContentTypesApi['getSchemaFile']>().mockResolvedValue('{}');
    const { result } = renderHook(() => useLoadSchemaFile(), {
      wrapper: wrapperFor({ getSchemaFile }),
    });
    result.current.mutate('article');
    await waitFor(() => expect(result.current.data).toBe('{}'));
    expect(getSchemaFile).toHaveBeenCalledWith('article');
  });

  it('fails once with the error code and no retry', async () => {
    const getSchemaFile = vi
      .fn<ContentTypesApi['getSchemaFile']>()
      .mockRejectedValue(failedWith(404, { errorCode: 'SCHEMA_FILE_NOT_FOUND' }));
    const { result } = renderHook(() => useLoadSchemaFile(), {
      wrapper: wrapperFor({ getSchemaFile }),
    });
    result.current.mutate('gone');
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(schemaSaveFailureOf(result.current.error).code).toBe('SCHEMA_FILE_NOT_FOUND');
    expect(getSchemaFile).toHaveBeenCalledTimes(1);
  });
});
