import { QueryClient } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';

import { fakeApi, TEST_USER, Wrapper } from '@/features/session/Session.fixture';
import type { AuthApi } from '@/features/session/sign-in/Auth.api';

import { CvSessionReload } from './CvSessionReload';

const refresh = vi.fn<() => void>();
beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal('location', { reload: refresh });
});
afterAll(() => vi.unstubAllGlobals());

const OWNER = { ...TEST_USER, role: 'owner' };
const apiFor = (user: typeof OWNER | null) =>
  fakeApi({ readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(user) });

afterEach(() => refresh.mockClear());

describe('CvSessionReload', () => {
  it('reloads once when the owner is signed in on a page rendered for no owner', async () => {
    const { rerender } = render(
      <Wrapper api={apiFor(OWNER)}>
        <CvSessionReload isRenderedForOwner={false} />
      </Wrapper>,
    );
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    rerender(
      <Wrapper api={apiFor(OWNER)}>
        <CvSessionReload isRenderedForOwner={false} />
      </Wrapper>,
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not reload again after a reload that left the same mismatch', async () => {
    window.sessionStorage.setItem('cv-session-reload-key', 'false/true');
    render(
      <Wrapper api={apiFor(null)}>
        <CvSessionReload isRenderedForOwner />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(window.sessionStorage.getItem('cv-session-reload-key')).toBe('false/true'),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it('clears the guard once the session matches the render', async () => {
    window.sessionStorage.setItem('cv-session-reload-key', 'false/true');
    const api = apiFor(OWNER);
    render(
      <Wrapper api={api}>
        <CvSessionReload isRenderedForOwner />
      </Wrapper>,
    );
    await waitFor(() => expect(window.sessionStorage.getItem('cv-session-reload-key')).toBeNull());
  });

  it('reloads when there is no session on a page rendered for the owner', async () => {
    render(
      <Wrapper api={apiFor(null)}>
        <CvSessionReload isRenderedForOwner />
      </Wrapper>,
    );
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it('treats a signed-in account that is not the owner as no owner', async () => {
    const api = apiFor({ ...OWNER, role: 'viewer' });
    render(
      <Wrapper api={api}>
        <CvSessionReload isRenderedForOwner={false} />
      </Wrapper>,
    );
    await waitFor(() => expect(api.readSession).toHaveBeenCalled());
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does nothing when the session matches the render', async () => {
    const api = apiFor(OWNER);
    render(
      <Wrapper api={api}>
        <CvSessionReload isRenderedForOwner />
      </Wrapper>,
    );
    await waitFor(() => expect(api.readSession).toHaveBeenCalled());
    expect(refresh).not.toHaveBeenCalled();
  });

  it('drops every CV query when it reloads', async () => {
    const client = new QueryClient();
    client.setQueryData(['cv', '/cv/x', 'no-account'], { a: 1 });
    client.setQueryData(['other'], 1);
    const spy = vi.spyOn(client, 'removeQueries');
    const { QueryClientProvider } = await import('@tanstack/react-query');
    const { WebSessionProvider } = await import('@/features/session');
    render(
      <QueryClientProvider client={client}>
        <WebSessionProvider api={apiFor(OWNER)}>
          <CvSessionReload isRenderedForOwner={false} />
        </WebSessionProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['cv'] }));
  });
});
