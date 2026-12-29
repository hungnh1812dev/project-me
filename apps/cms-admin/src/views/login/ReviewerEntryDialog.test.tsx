import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { API_ERROR_CODES } from '@config/Http.constants';
import { EN_TEXT } from '@config/locales/en';
import { REVIEWER_NOTE_LIMITS, REVIEWER_VISITOR_ROLES } from '@config/Reviewer.constants';
import type { FakeReply } from '@test/FakeApi.fixture';
import { humanCheckFake } from '@test/HumanCheck.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { STATUS, SESSIONS, PASS_TOKEN } = API_ENDPOINTS.REVIEWER;
const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const copy = EN_TEXT.reviewer.entry;

const SECONDS_PER_HOUR = 3600;

/** A token the session reads as fresh, so entering starts no renewal. */
const freshToken = () => {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SECONDS_PER_HOUR }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
};

const GRANT = {
  accessToken: freshToken(),
  expiresAt: '2026-12-13T00:00:00.000Z',
  readableSubjects: ['media'],
};

async function openDialog(enterReply: () => FakeReply | Promise<FakeReply>) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 401 }),
    [`GET ${STATUS}`]: () => ({ status: 200, data: { enabled: true, isOpen: true } }),
    [`POST ${SESSIONS}`]: enterReply,
    [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.LOGIN);
  const opener = await screen.findByRole('button', { name: copy.open });
  await userEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: copy.title });
  return { api, opener, dialog };
}

const noteEditor = () => screen.findByRole('textbox', { name: copy.noteLabel });
const roleSelect = () =>
  screen.getByRole('combobox', { name: new RegExp(`^${copy.visitorRoleLabel}`) });
const chooseRole = () => userEvent.selectOptions(roleSelect(), 'recruiter');

/** jsdom cannot type into ProseMirror; Tiptap exposes the editor on its DOM node. */
async function writeNote(content: string) {
  const element = (await noteEditor()) as HTMLElement & {
    editor: { commands: { insertContent(content: string): boolean } };
  };
  act(() => {
    element.editor.commands.insertContent(content);
  });
}

/** jsdom has no ClipboardEvent: inserting HTML runs it through the same editor schema a paste does. */
const pasteHtml = writeNote;

async function submittedBody(api: Awaited<ReturnType<typeof openDialog>>['api']) {
  await waitFor(() => expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(1));
  return JSON.parse(String(api.callsTo(`POST ${SESSIONS}`)[0]?.data)) as {
    visitorRole: string;
    note: string;
    turnstileToken: string;
  };
}

const submittedNote = async (api: Awaited<ReturnType<typeof openDialog>>['api']) =>
  (await submittedBody(api)).note;

const startButton = () => screen.getByRole('button', { name: copy.submit });

describe('ReviewerEntryDialog', () => {
  it('titles the dialog, labels the note and lists only the four note tools', async () => {
    const { dialog } = await openDialog(() => ({ status: 201, data: GRANT }));
    await noteEditor();
    const toolbar = within(dialog).getByRole('toolbar', { name: copy.richtext.toolbar });
    const names = within(toolbar)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual([
      copy.richtext.bold,
      copy.richtext.italic,
      copy.richtext.bulletList,
      copy.richtext.orderedList,
    ]);
    expect(within(dialog).getByTestId('turnstile-reviewer-enter')).toBeInTheDocument();
  });

  it('puts Cancel before the primary button', async () => {
    const { dialog } = await openDialog(() => ({ status: 201, data: GRANT }));
    const buttons = within(dialog).getAllByRole('button', {
      name: new RegExp(`^(${copy.cancel}|${copy.submit})$`),
    });
    expect(buttons.map((button) => button.textContent)).toEqual([copy.cancel, copy.submit]);
  });

  it('keeps the submit disabled until the human check gives a token', async () => {
    humanCheckFake.solves = false;
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await noteEditor();
    expect(startButton()).toBeDisabled();
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);
  });

  it('offers every visitor role and starts with none chosen', async () => {
    await openDialog(() => ({ status: 201, data: GRANT }));
    const options = within(roleSelect()).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      copy.visitorRolePlaceholder,
      ...REVIEWER_VISITOR_ROLES.map((role) => EN_TEXT.reviewer.visitorRoles[role]),
    ]);
    expect(roleSelect()).toHaveValue('');
    expect(roleSelect()).toBeRequired();
    expect(await noteEditor()).not.toBeRequired();
  });

  it('asks for a role and sends nothing while none is chosen', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('Reading the CV');
    await userEvent.click(startButton());
    expect(await screen.findByText(copy.validation.visitorRoleRequired)).toBeInTheDocument();
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);

    await chooseRole();
    await waitFor(() =>
      expect(screen.queryByText(copy.validation.visitorRoleRequired)).not.toBeInTheDocument(),
    );
  });

  it('starts with a role and no note', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await noteEditor();
    await chooseRole();
    await userEvent.click(startButton());
    expect(await submittedBody(api)).toMatchObject({ visitorRole: 'recruiter', note: '' });
  });

  it('shows no error on empty fields that were only blurred or reopened', async () => {
    const { dialog } = await openDialog(() => ({ status: 201, data: GRANT }));
    const editor = await noteEditor();
    act(() => editor.focus());
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: copy.open }));
    await screen.findByRole('dialog', { name: copy.title });
    await noteEditor();
    expect(screen.queryByText(copy.validation.visitorRoleRequired)).not.toBeInTheDocument();
  });

  it('refuses a note over the text limit before sending', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('x'.repeat(REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH + 1));
    await chooseRole();
    await userEvent.click(startButton());
    expect(await screen.findByText(copy.validation.noteTooLong)).toBeInTheDocument();
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);
  });

  it('strips a pasted link, image and script and sends the text that is shown', async () => {
    const { api, dialog } = await openDialog(() => ({ status: 201, data: GRANT }));
    await pasteHtml(
      '<p>See <a href="https://example.test">my site</a><img src="x.png" alt="pic"><script>alert(1)</script></p>',
    );
    expect(within(dialog).getByText(/See my site/)).toBeInTheDocument();
    await chooseRole();
    await userEvent.click(startButton());
    const note = await submittedNote(api);
    expect(note).toBe('<p>See my site</p>');
    expect(note).not.toMatch(/<a |<img|<script|href|src=/i);
  });

  it('keeps pasted bold and list formatting', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await pasteHtml('<p><strong>Hiring</strong></p><ul><li>media</li></ul>');
    await chooseRole();
    await userEvent.click(startButton());
    expect(await submittedNote(api)).toMatch(
      /^<p><strong>Hiring<\/strong><\/p><ul><li><p>media<\/p><\/li><\/ul>/,
    );
  });

  it('accepts a note of exactly the text limit', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('x'.repeat(REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH));
    await chooseRole();
    await userEvent.click(startButton());
    expect(await submittedNote(api)).toBe(
      `<p>${'x'.repeat(REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH)}</p>`,
    );
    expect(screen.queryByText(copy.validation.noteTooLong)).not.toBeInTheDocument();
  });

  it('sends the role, the note and the token, then leaves the sign-in page', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('Reading the CV');
    await chooseRole();
    await userEvent.click(startButton());

    const body = await submittedBody(api);
    expect(body.visitorRole).toBe('recruiter');
    expect(body.note).toBe('<p>Reading the CV</p>');
    expect(body.turnstileToken).toMatch(/^reviewer-enter-token-/);
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { level: 1, name: EN_TEXT.login.title }),
      ).not.toBeInTheDocument();
    });
  });

  it('shows the refusal text, keeps the note and starts a fresh check', async () => {
    const { dialog } = await openDialog(() => ({
      status: 429,
      data: { errorCode: API_ERROR_CODES.REVIEWER_CAPACITY_REACHED },
      headers: { 'retry-after': '120' },
    }));
    await writeNote('Reading the CV');
    await chooseRole();
    await userEvent.click(startButton());

    expect(
      await within(dialog).findByText(EN_TEXT.reviewer.access.errors.capacityReachedIn(2)),
    ).toBeInTheDocument();
    expect(humanCheckFake.resetFormIds).toEqual(['reviewer-enter']);
    expect(within(dialog).getByText('Reading the CV')).toBeInTheDocument();
  });

  it('hides the entry button without a new status request when access is closed', async () => {
    const { api, dialog } = await openDialog(() => ({
      status: 403,
      data: { errorCode: API_ERROR_CODES.REVIEWER_DISABLED },
    }));
    await writeNote('Reading the CV');
    await chooseRole();
    await userEvent.click(startButton());

    expect(await within(dialog).findByText(EN_TEXT.reviewer.access.errors.disabled)).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: copy.open, hidden: true }),
      ).not.toBeInTheDocument(),
    );
    expect(api.callsTo(`GET ${STATUS}`)).toHaveLength(1);
  });

  it('leaves the entry button as it is on any other refusal', async () => {
    const { api, dialog } = await openDialog(() => ({
      status: 429,
      data: { errorCode: API_ERROR_CODES.REVIEWER_CAPACITY_REACHED },
    }));
    await writeNote('Reading the CV');
    await chooseRole();
    await userEvent.click(startButton());

    await within(dialog).findByText(EN_TEXT.reviewer.access.errors.capacityReached);
    expect(screen.getByRole('button', { name: copy.open, hidden: true })).toBeInTheDocument();
    expect(api.callsTo(`GET ${STATUS}`)).toHaveLength(1);
  });

  it('closes with Escape and gives focus back to the entry button', async () => {
    const { opener } = await openDialog(() => ({ status: 201, data: GRANT }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('closes with Cancel and sends nothing', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await userEvent.click(screen.getByRole('button', { name: copy.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);
  });
});
