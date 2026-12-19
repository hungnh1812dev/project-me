import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SIGN_IN_MOCK } from '@/apis/server/graphql/mocks/SignIn.mock';
import { SITE_HEADER_MOCK } from '@/apis/server/graphql/mocks/SiteHeader.mock';

import { LAST_RESORT_TEXT } from '../../../config/fallback/LastResort.constants';
import {
  fakeApi,
  TEST_USER,
  TEST_USER_WITHOUT_AVATAR,
  Wrapper,
} from '../../../features/session/Session.fixture';
import type { AuthApi } from '../../../features/session/sign-in/Auth.api';
import { formatText } from '../../../lib/text/TextTemplate.rules';
import { AccountMenu } from './AccountMenu';

const login = SIGN_IN_MOCK.signInText;
const { author } = SITE_HEADER_MOCK.header;

function renderMenu(
  options: { api?: ReturnType<typeof fakeApi>; signInText?: typeof login | null } = {},
) {
  const { api = fakeApi(), signInText = login } = options;
  const user = userEvent.setup();
  const view = render(
    <Wrapper api={api}>
      <AccountMenu author={author} signInText={signInText} />
    </Wrapper>,
  );
  return { user, api, ...view };
}

function signedInApi(account = TEST_USER) {
  return fakeApi({ readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(account) });
}

const triggerName = formatText(login.signedInAs, { name: TEST_USER.displayName });

describe('account dropdown', () => {
  it('names the trigger by the signed-in text', async () => {
    renderMenu({ api: signedInApi() });
    expect(await screen.findByRole('button', { name: triggerName })).toBeInTheDocument();
  });

  it('names the trigger by the built-in text when the sign-in text did not load', async () => {
    renderMenu({ api: signedInApi(), signInText: null });
    expect(
      await screen.findByRole('button', { name: LAST_RESORT_TEXT.accountMenu }),
    ).toBeInTheDocument();
  });

  it('draws the thumbnail with an empty alt', async () => {
    const { container } = renderMenu({ api: signedInApi() });
    await screen.findByRole('button', { name: triggerName });
    // Radix shows the image only after it loads; the fallback holds the initials until then.
    expect(screen.getByText('MO')).toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('alt') ?? '').toBe('');
  });

  it('shows the initials when there is no avatar', async () => {
    const { container } = renderMenu({ api: signedInApi(TEST_USER_WITHOUT_AVATAR) });
    await screen.findByRole('button', { name: triggerName });
    expect(screen.getByText('MO')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('holds exactly the label, a separator and the Sign out item, with no link', async () => {
    const { user } = renderMenu({ api: signedInApi() });
    await user.click(await screen.findByRole('button', { name: triggerName }));
    const menu = await screen.findByRole('menu');
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    expect(screen.getByRole('menuitem', { name: author.btnLogoutText })).toBeInTheDocument();
    expect(menu).toHaveTextContent(TEST_USER.displayName);
    expect(menu).toHaveTextContent(TEST_USER.email);
    expect(menu).toHaveTextContent(TEST_USER.role);
    expect(screen.getByRole('separator')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('uses the built-in Sign out text without the header text', async () => {
    const api = signedInApi();
    const user = userEvent.setup();
    render(
      <Wrapper api={api}>
        <AccountMenu author={null} signInText={login} />
      </Wrapper>,
    );
    await user.click(await screen.findByRole('button', { name: triggerName }));
    expect(
      await screen.findByRole('menuitem', { name: LAST_RESORT_TEXT.signOut }),
    ).toBeInTheDocument();
  });

  it('signs out from the item', async () => {
    const { user, api } = renderMenu({ api: signedInApi() });
    await user.click(await screen.findByRole('button', { name: triggerName }));
    await user.click(await screen.findByRole('menuitem', { name: author.btnLogoutText }));
    await waitFor(() => expect(api.logout).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: author.btnLoginText })).toBeInTheDocument();
  });

  it('shows the sign-out failure as an alert next to the button', async () => {
    const api = signedInApi();
    api.logout.mockRejectedValue(new Error('network'));
    const { user } = renderMenu({ api });
    await user.click(await screen.findByRole('button', { name: triggerName }));
    await user.click(await screen.findByRole('menuitem', { name: author.btnLogoutText }));
    expect(await screen.findByRole('alert')).toHaveTextContent(login.signOutFailed);
    expect(screen.getByRole('button', { name: triggerName })).toBeInTheDocument();
  });

  it.each([
    ['Enter', '{Enter}'],
    ['Space', ' '],
    ['ArrowDown', '{ArrowDown}'],
  ])('opens with %s and Esc returns focus to the trigger', async (_name, keys) => {
    const { user } = renderMenu({ api: signedInApi() });
    const trigger = await screen.findByRole('button', { name: triggerName });
    trigger.focus();
    await user.keyboard(keys);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});
