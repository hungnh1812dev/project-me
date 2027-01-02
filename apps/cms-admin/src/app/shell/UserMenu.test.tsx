import { LeaveGuardProvider, useLeaveGuard } from '@components/layouts/LeaveGuard';
import { API_ENDPOINTS } from '@config/Api.endpoints';
import { EN_TEXT } from '@config/locales/en';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import {
  createTestServices,
  renderApp,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UserMenu } from './UserMenu';

const { REFRESH, LOGOUT, ME } = API_ENDPOINTS.AUTH;
const session = EN_TEXT.session;

async function open(user: CurrentUser = TEST_USER) {
  const harness = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`POST ${LOGOUT}`]: () => ({ status: 204 }),
  });
  await harness.services.session.restore();
  renderApp(harness.services);
  const trigger = await screen.findByRole('button', {
    name: session.accountMenu(user.displayName),
  });
  return { ...harness, trigger };
}

const AVATAR = { id: 'media-1', url: '/media/full.png', thumbnailUrl: '/media/thumb.png' };

/** jsdom never loads images; this stub settles the load the avatar waits for. */
function stubImageLoading(outcome: 'load' | 'error') {
  class FakeImage extends EventTarget {
    referrerPolicy = '';
    crossOrigin: string | null = null;
    complete = false;
    naturalWidth = 0;
    set src(_value: string) {
      queueMicrotask(() => {
        this.complete = true;
        this.naturalWidth = outcome === 'load' ? 1 : 0;
        this.dispatchEvent(new Event(outcome));
      });
    }
  }
  vi.stubGlobal('Image', FakeImage);
}

describe('UserMenu', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the thumbnail as a decorative image and keeps the button name', async () => {
    stubImageLoading('load');
    const { trigger } = await open({ ...TEST_USER, avatar: AVATAR });
    const image = await vi.waitFor(() => {
      const found = trigger.querySelector('img');
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });
    expect(image).toHaveAttribute('src', AVATAR.thumbnailUrl);
    expect(image).toHaveAttribute('alt', '');
    expect(trigger).toHaveAccessibleName(session.accountMenu(TEST_USER.displayName));
  });

  it('shows the initials when the image fails to load', async () => {
    stubImageLoading('error');
    const { trigger } = await open({ ...TEST_USER, avatar: AVATAR });
    expect(trigger).toHaveTextContent('MT');
    expect(trigger.querySelector('img')).toBeNull();
  });

  it('shows the owner the account header and four actions', async () => {
    const { trigger } = await open();
    expect(trigger).toHaveTextContent('MT');
    expect(trigger.querySelector('img')).toBeNull();

    await userEvent.click(trigger);

    expect(screen.getByText(TEST_USER.displayName)).toBeInTheDocument();
    expect(screen.getByText(TEST_USER.email)).toBeInTheDocument();
    expect(screen.getByText(TEST_USER.role)).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      session.profileLink,
      session.changePasswordLink,
      session.securityLink,
      session.signOut,
    ]);
  });

  it('shows a reviewer session End review only, and ends it', async () => {
    const { services, api } = createTestServices({
      ...reviewerPassHandlers(['media']),
      [`DELETE ${API_ENDPOINTS.REVIEWER.PASS}`]: () => ({ status: 204 }),
    });
    startReviewerSession(services, ['media']);
    renderApp(services);
    await userEvent.click(await screen.findByRole('button', { name: session.reviewerMenu }));

    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      session.endReview,
    ]);
    await userEvent.click(screen.getByRole('menuitem', { name: session.endReview }));
    await vi.waitFor(() =>
      expect(api.callsTo(`DELETE ${API_ENDPOINTS.REVIEWER.PASS}`)).toHaveLength(1),
    );
  });

  it('opens from the keyboard and closes on Escape', async () => {
    const { trigger } = await open();
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('signs out once', async () => {
    const { api, trigger } = await open();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('menuitem', { name: session.signOut }));

    expect(
      await screen.findByRole('heading', { level: 1, name: EN_TEXT.login.title }),
    ).toBeVisible();
    expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(1);
  });

  describe('with a page holding unsaved work', () => {
    function UnsavedPage() {
      useLeaveGuard(true);
      return <UserMenu />;
    }

    async function openGuarded() {
      const harness = createTestServices({
        [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
        [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
        [`POST ${LOGOUT}`]: () => ({ status: 204 }),
      });
      await harness.services.session.restore();
      renderInApp(
        harness.services,
        <LeaveGuardProvider>
          <UnsavedPage />
        </LeaveGuardProvider>,
      );
      await userEvent.click(
        await screen.findByRole('button', { name: session.accountMenu(TEST_USER.displayName) }),
      );
      await userEvent.click(screen.getByRole('menuitem', { name: session.signOut }));
      return harness;
    }

    it('keeps the session when the user stays', async () => {
      const { api } = await openGuarded();
      await userEvent.click(
        await screen.findByRole('button', { name: EN_TEXT.common.leaveDialog.stay }),
      );
      expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(0);
    });

    it('signs out when the user leaves', async () => {
      const { api } = await openGuarded();
      await userEvent.click(
        await screen.findByRole('button', { name: EN_TEXT.common.leaveDialog.leave }),
      );
      await vi.waitFor(() => expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(1));
    });
  });
});
