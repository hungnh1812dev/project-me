import { API_ENDPOINTS } from '@configs/Api.endpoints';
import { APP_ROUTES } from '@configs/App.routes';
import { API_ERROR_CODES } from '@configs/Http.constants';
import { EN_TEXT } from '@configs/locales/en';
import { REVIEWER_NOTE_LIMITS } from '@features/reviewer/Reviewer.constants';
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

const noteEditor = () => screen.findByRole('textbox', { name: new RegExp(copy.noteLabel) });
/** jsdom cannot type into ProseMirror; Tiptap exposes the editor on its DOM node. */
async function writeNote(content: string) {
  const element = (await noteEditor()) as HTMLElement & {
    editor: { commands: { insertContent(content: string): boolean } };
  };
  act(() => {
    element.editor.commands.insertContent(content);
  });
}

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

  it('asks for a note and sends nothing while it is empty', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await userEvent.click(startButton());
    expect(await screen.findByText(copy.validation.noteRequired)).toBeInTheDocument();
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);
  });

  it('refuses a note over the text limit before sending', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('x'.repeat(REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH + 1));
    await userEvent.click(startButton());
    expect(await screen.findByText(copy.validation.noteTooLong)).toBeInTheDocument();
    expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(0);
  });

  it('sends the note and the token, then leaves the sign-in page', async () => {
    const { api } = await openDialog(() => ({ status: 201, data: GRANT }));
    await writeNote('Hiring manager');
    await userEvent.click(startButton());

    await waitFor(() => expect(api.callsTo(`POST ${SESSIONS}`)).toHaveLength(1));
    const body = JSON.parse(String(api.callsTo(`POST ${SESSIONS}`)[0]?.data)) as {
      note: string;
      turnstileToken: string;
    };
    expect(body.note).toBe('<p>Hiring manager</p>');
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
    await writeNote('Hiring manager');
    await userEvent.click(startButton());

    expect(
      await within(dialog).findByText(EN_TEXT.reviewer.access.errors.capacityReachedIn(2)),
    ).toBeInTheDocument();
    expect(humanCheckFake.resetFormIds).toEqual(['reviewer-enter']);
    expect(within(dialog).getByText('Hiring manager')).toBeInTheDocument();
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
