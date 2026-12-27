import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { MediaFile } from '@features/media/api/Media.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  findToast,
  renderApp,
  TEST_USER,
  toastToneOf,
} from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const copy = EN_TEXT.security.profile;
const AVATAR = {
  id: 'media-0',
  url: 'https://cdn.test/me.png',
  thumbnailUrl: 'https://cdn.test/me-t.png',
};
const NEW_AVATAR = {
  id: 'media-1',
  url: 'https://cdn.test/new.png',
  thumbnailUrl: 'https://cdn.test/new-t.png',
};

const PICKED_FILE: MediaFile = {
  id: NEW_AVATAR.id,
  fileName: 'portrait.png',
  mimeType: 'image/png',
  size: 2048,
  width: 10,
  height: 10,
  alt: null,
  url: NEW_AVATAR.url,
  thumbnailUrl: NEW_AVATAR.thumbnailUrl,
  isReviewerPreset: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  sha256: 'abcdef0123456789',
};

/** jsdom never loads images; this stub settles the load the avatar waits for. */
function stubImageLoading() {
  class FakeImage extends EventTarget {
    referrerPolicy = '';
    crossOrigin: string | null = null;
    complete = false;
    naturalWidth = 0;
    set src(_value: string) {
      queueMicrotask(() => {
        this.complete = true;
        this.naturalWidth = 1;
        this.dispatchEvent(new Event('load'));
      });
    }
  }
  vi.stubGlobal('Image', FakeImage);
}

function sentBody(calls: { data?: unknown }[]) {
  return JSON.parse(String(calls[0]?.data)) as unknown;
}

const avatarImage = () => screen.getByRole('main').querySelector('img');

async function open(user: typeof TEST_USER, handlers: Record<string, FakeHandler> = {}) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${API_ENDPOINTS.MEDIA.LIST}`]: () => ({
      status: 200,
      data: { data: [PICKED_FILE], meta: { page: 1, pageSize: 10, total: 1 } },
    }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.PROFILE);
  await screen.findByRole('heading', { level: 1, name: copy.title });
  return { api };
}

describe('ProfilePage', () => {
  beforeEach(stubImageLoading);
  afterEach(() => vi.unstubAllGlobals());

  it('shows name, email and role read-only', async () => {
    const { api } = await open(TEST_USER);
    const details = within(screen.getByRole('main'));
    expect(details.getByText(copy.name)).toBeInTheDocument();
    expect(details.getByText(TEST_USER.displayName)).toBeInTheDocument();
    expect(details.getByText(TEST_USER.email)).toBeInTheDocument();
    expect(details.getByText(TEST_USER.role)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(1);
  });

  it('offers Change but no Remove while the account has no avatar', async () => {
    await open(TEST_USER);
    expect(screen.getByRole('button', { name: copy.avatar.change })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.avatar.remove })).toBeNull();
  });

  it('shows the avatar and no buttons to an account without media read', async () => {
    await open({ ...TEST_USER, role: 'editor', avatar: AVATAR, permissions: [] });
    await waitFor(() => expect(avatarImage()).toHaveAttribute('src', AVATAR.url));
    expect(screen.queryByRole('button', { name: copy.avatar.change })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.avatar.remove })).toBeNull();
  });

  it('shows the buttons to a role that reads media', async () => {
    await open({ ...TEST_USER, role: 'editor', permissions: ['media:read'] });
    expect(screen.getByRole('button', { name: copy.avatar.change })).toBeInTheDocument();
  });

  it('hides the buttons from a reviewer', async () => {
    await open({ ...TEST_USER, role: 'reviewer' });
    expect(screen.queryByRole('button', { name: copy.avatar.change })).toBeNull();
  });

  it('returns focus to Change avatar when the picker closes with Escape', async () => {
    await open(TEST_USER);
    const change = screen.getByRole('button', { name: copy.avatar.change });
    await userEvent.click(change);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(change).toHaveFocus());
  });

  it('marks the current avatar in the picker', async () => {
    await open({ ...TEST_USER, avatar: NEW_AVATAR });
    await userEvent.click(screen.getByRole('button', { name: copy.avatar.change }));
    const dialog = await screen.findByRole('dialog');
    const file = await within(dialog).findByRole('button', { name: /portrait\.png/ });
    expect(file).toHaveAttribute('aria-pressed', 'true');
  });

  it('saves a picked image at once, shows it and toasts', async () => {
    const { api } = await open(TEST_USER, {
      [`PATCH ${ME}`]: () => ({ status: 200, data: { ...TEST_USER, avatar: NEW_AVATAR } }),
    });
    await userEvent.click(screen.getByRole('button', { name: copy.avatar.change }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByRole('button', { name: /portrait\.png/ }));

    expect(await findToast(copy.avatar.changed)).toBeInTheDocument();
    expect(toastToneOf(copy.avatar.changed)).toBe('success');
    expect(sentBody(api.callsTo(`PATCH ${ME}`))).toEqual({ avatarMediaId: 'media-1' });
    await waitFor(() => expect(avatarImage()).toHaveAttribute('src', NEW_AVATAR.url));
    expect(screen.getByRole('button', { name: copy.avatar.remove })).toBeInTheDocument();
  });

  it('removes the avatar and toasts', async () => {
    const { api } = await open(
      { ...TEST_USER, avatar: AVATAR },
      { [`PATCH ${ME}`]: () => ({ status: 200, data: { ...TEST_USER, avatar: null } }) },
    );
    await userEvent.click(screen.getByRole('button', { name: copy.avatar.remove }));

    expect(await findToast(copy.avatar.removed)).toBeInTheDocument();
    expect(sentBody(api.callsTo(`PATCH ${ME}`))).toEqual({ avatarMediaId: null });
    expect(screen.queryByRole('button', { name: copy.avatar.remove })).toBeNull();
    expect(avatarImage()).toBeNull();
  });

  it('keeps the old avatar and shows the error when the call fails', async () => {
    await open(
      { ...TEST_USER, avatar: AVATAR },
      { [`PATCH ${ME}`]: () => ({ status: 500, data: {} }) },
    );
    await userEvent.click(screen.getByRole('button', { name: copy.avatar.remove }));

    expect(await screen.findByRole('alert')).toHaveTextContent(copy.avatar.failed);
    await waitFor(() => expect(avatarImage()).toHaveAttribute('src', AVATAR.url));
    expect(screen.getByRole('button', { name: copy.avatar.remove })).toBeEnabled();
  });

  it('says the file must be an image on AVATAR_NOT_AN_IMAGE', async () => {
    await open(
      { ...TEST_USER, avatar: AVATAR },
      {
        [`PATCH ${ME}`]: () => ({
          status: 422,
          data: { errorCode: 'AVATAR_NOT_AN_IMAGE' },
        }),
      },
    );
    await userEvent.click(screen.getByRole('button', { name: copy.avatar.remove }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.avatar.notAnImage);
  });
});
