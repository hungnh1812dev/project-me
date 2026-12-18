import { HEALTH_QUERY_RETRY } from '@configs/Http.constants';
import { QueryClient, type DefaultOptions } from '@tanstack/react-query';

/** What every query starts with; a session kind may replace it and restore it later. */
export const BASE_QUERY_DEFAULTS: DefaultOptions = {
  queries: { retry: HEALTH_QUERY_RETRY },
};

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: BASE_QUERY_DEFAULTS });
}
