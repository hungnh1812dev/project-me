import { API_ENDPOINTS } from '@config/Api.endpoints';
import { contentEditPath } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { PermissionRow } from '@features/access/api/Access.api';
import type { PublishState } from '@features/content/Content.constants';
import { CV_PAGE_TYPE } from '@test/CvPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  findToast,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { CONTENT_TYPES, DOCUMENTS, ROLES } = API_ENDPOINTS;
const copy = EN_TEXT.content;
const actions = copy.actions;
const SLUG = 'cv-page';
const DOC_ID = 'doc_1';
const BY_ID = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;
const SAVE = `PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;
const PUBLISH = `POST ${DOCUMENTS.COLLECTION.PUBLISH(SLUG, DOC_ID)}`;
const UNPUBLISH = `POST ${DOCUMENTS.COLLECTION.UNPUBLISH(SLUG, DOC_ID)}`;
const DISCARD = `POST ${DOCUMENTS.COLLECTION.DISCARD(SLUG, DOC_ID)}`;

function draftOf(publishState: PublishState | undefined, version = 3) {
  return {
    documentId: DOC_ID,
    version,
    values: { position: 'Engineer', isMain: false, name: 'Acme', summary: '<p>Hi</p>' },
    components: {},
    _maskedFields: [] as string[],
    ...(publishState === undefined ? {} : { publishState }),
  };
}

function row(action: PermissionRow['action'], writableFields: string[] | null): PermissionRow {
  return {
    subject: SLUG,
    action,
    readableFields: null,
    writableFields,
    conditions: null,
  };
}

interface OpenOptions {
  role?: string;
  permissions?: PermissionRow[];
  type?: unknown;
}

async function open(
  state: PublishState | undefined,
  handlers: Record<string, FakeHandler> = {},
  { role = 'owner', permissions = [], type = CV_PAGE_TYPE }: OpenOptions = {},
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({
      status: 200,
      data: { ...TEST_USER, role, rolePermissions: permissions },
    }),
    [`GET ${ROLES.LIST}`]: () => ({
      status: 200,
      data: { data: [{ id: 'r1', slug: role, name: role, rank: 5, permissions }] },
    }),
    [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: () => ({ status: 200, data: type }),
    [BY_ID]: () => ({ status: 200, data: draftOf(state) }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, contentEditPath(SLUG, DOC_ID));
  await screen.findByLabelText('Position');
  return { api };
}

const button = (name: string) => screen.queryByRole('button', { name });
const moreActions = () => screen.queryByRole('button', { name: actions.moreActions });
/** The menu item, opening "More actions" first; null when the menu or the item is absent. */
async function menuItem(name: string) {
  const shown = screen.queryByRole('menuitem', { name });
  if (shown !== null) return shown;
  const trigger = moreActions();
  if (trigger === null) return null;
  await userEvent.click(trigger);
  return screen.queryByRole('menuitem', { name });
}
async function chooseMenuItem(name: string) {
  const item = await menuItem(name);
  if (item === null) throw new Error(`No menu item ${name}`);
  await userEvent.click(item);
}
const isDisabled = (item: HTMLElement | null) => item?.getAttribute('aria-disabled') === 'true';
const dirtyForm = async () => userEvent.type(await screen.findByLabelText('Position'), '!');

describe('DocumentEditPage lifecycle: badge and enabled states', () => {
  it.each([
    ['draft', copy.publishState.draft, { publish: true, unpublish: false, discard: false }],
    ['modified', copy.publishState.modified, { publish: true, unpublish: true, discard: true }],
    ['published', copy.publishState.published, { publish: false, unpublish: true, discard: false }],
  ] as const)(
    'state %s shows its badge and enables the right actions',
    async (state, label, on) => {
      await open(state);
      expect(await screen.findByText(label)).toBeInTheDocument();
      expect(button(actions.publish)).toHaveProperty('disabled', !on.publish);
      // Nothing edited yet: Save is off.
      expect(button(copy.save)).toBeDisabled();
      expect(isDisabled(await menuItem(actions.unpublish))).toBe(!on.unpublish);
      expect(isDisabled(await menuItem(actions.discard))).toBe(!on.discard);
    },
  );

  it('enables Save and disables Publish while the form has unsaved edits', async () => {
    await open('modified');
    await dirtyForm();
    expect(button(copy.save)).toBeEnabled();
    expect(button(actions.publish)).toBeDisabled();
  });

  it('shows no badge and only Save for a type without draft and publish', async () => {
    await open(undefined, {}, { type: { ...CV_PAGE_TYPE, draftAndPublish: false } });
    await dirtyForm();
    expect(button(copy.save)).toBeEnabled();
    expect(button(actions.publish)).toBeNull();
    expect(moreActions()).toBeNull();
    expect(screen.queryByText(copy.publishState.draft)).toBeNull();
  });

  it('shows no actions to a reviewer', async () => {
    const { services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: () => ({ status: 200, data: CV_PAGE_TYPE }),
      [BY_ID]: () => ({ status: 200, data: draftOf('published') }),
    });
    startReviewerSession(services, [SLUG]);
    renderApp(services, contentEditPath(SLUG, DOC_ID));
    await screen.findByLabelText('Position');
    expect(button(copy.save)).toBeNull();
    expect(button(actions.publish)).toBeNull();
    expect(moreActions()).toBeNull();
  });

  it('shows only the actions the role holds', async () => {
    await open(
      'modified',
      {},
      { role: 'editor', permissions: [row('update', ['position']), row('publish', null)] },
    );
    expect(await screen.findByText(copy.publishState.modified)).toBeInTheDocument();
    expect(button(actions.publish)).toBeEnabled();
    // Neither Unpublish nor Discard (update is held, but not write access to every field).
    expect(moreActions()).toBeNull();
  });

  it('offers Discard when update covers every field', async () => {
    await open('modified', {}, { role: 'editor', permissions: [row('update', null)] });
    await screen.findByRole('button', { name: actions.moreActions });
    expect(isDisabled(await menuItem(actions.discard))).toBe(false);
    expect(await menuItem(actions.unpublish)).toBeNull();
    expect(button(actions.publish)).toBeNull();
  });
});

describe('DocumentEditPage lifecycle: actions', () => {
  it('publishes with the loaded version and shows Published', async () => {
    let state: PublishState = 'modified';
    const { api } = await open('modified', {
      [BY_ID]: () => ({ status: 200, data: draftOf(state) }),
      [PUBLISH]: () => {
        state = 'published';
        return { status: 200, data: { documentId: DOC_ID, version: 3 } };
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: actions.publish }));
    expect(await findToast(actions.published)).toBeInTheDocument();
    expect(JSON.parse(String(api.callsTo(PUBLISH)[0]?.data))).toEqual({ expectedVersion: 3 });
    expect(await screen.findByText(copy.publishState.published)).toBeInTheDocument();
    expect(button(actions.publish)).toBeDisabled();
  });

  it('enables Publish after one save when Publish was pressed first, with richtext the server rewrote', async () => {
    const EDITOR_LOAD_MS = 5000;
    let version = 3;
    let publishedVersion = 2;
    let position = 'Engineer';
    // The server writes `<br />` and no paragraph after the list; the editor writes both otherwise.
    const summary = '<p>One<br />two</p><ul><li><p>three</p></li></ul>';
    const { api } = await open('modified', {
      [BY_ID]: () => {
        const draft = draftOf(version === publishedVersion ? 'published' : 'modified', version);
        return { status: 200, data: { ...draft, values: { ...draft.values, position, summary } } };
      },
      [PUBLISH]: () => {
        publishedVersion = version;
        return { status: 200, data: { documentId: DOC_ID, version } };
      },
      [SAVE]: (config) => {
        const body = JSON.parse(String(config.data)) as { values: { position: string } };
        position = body.values.position;
        version += 1;
        return { status: 200, data: { documentId: DOC_ID, version } };
      },
    });
    // The editor loads lazily; the form must stay clean once it is there.
    await screen.findByRole('textbox', { name: 'Summary' }, { timeout: EDITOR_LOAD_MS });
    expect(button(copy.save)).toBeDisabled();
    await userEvent.click(await screen.findByRole('button', { name: actions.publish }));
    expect(await screen.findByText(copy.publishState.published)).toBeInTheDocument();

    await dirtyForm();
    // Publish pressed before Save does nothing and must not leave the form stuck.
    await userEvent.click(screen.getByRole('button', { name: actions.publish }));
    expect(api.callsTo(PUBLISH)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByText(copy.publishState.modified)).toBeInTheDocument();
    await screen.findByRole('textbox', { name: 'Summary' }, { timeout: EDITOR_LOAD_MS });
    await waitFor(() => expect(button(actions.publish)).toBeEnabled());
    expect(button(copy.save)).toBeDisabled();
    // One save was enough, and only the edited field was sent.
    expect(api.callsTo(SAVE)).toHaveLength(1);
    expect(JSON.parse(String(api.callsTo(SAVE)[0]?.data))).toMatchObject({
      values: { position: 'Engineer!' },
    });
    expect(String(api.callsTo(SAVE)[0]?.data)).not.toContain('summary');
  });

  it('confirms Unpublish: Cancel keeps it, confirm unpublishes and shows Draft', async () => {
    let state: PublishState = 'published';
    const { api } = await open('published', {
      [BY_ID]: () => ({ status: 200, data: draftOf(state) }),
      [UNPUBLISH]: () => {
        state = 'draft';
        return { status: 204, data: null };
      },
    });
    const trigger = await screen.findByRole('button', { name: actions.moreActions });
    await chooseMenuItem(actions.unpublish);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(actions.unpublishDialog.title)).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: actions.unpublishDialog.cancel }),
    ).toHaveFocus();

    await userEvent.click(
      within(dialog).getByRole('button', { name: actions.unpublishDialog.cancel }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trigger).toHaveFocus();
    expect(api.callsTo(UNPUBLISH)).toHaveLength(0);

    await chooseMenuItem(actions.unpublish);
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: actions.unpublishDialog.confirm,
      }),
    );
    expect(await findToast(actions.unpublished)).toBeInTheDocument();
    expect(await screen.findByText(copy.publishState.draft)).toBeInTheDocument();
    expect(isDisabled(await menuItem(actions.unpublish))).toBe(true);
  });

  it('confirms Discard, names the unsaved edits, and shows Published after', async () => {
    let state: PublishState = 'modified';
    let version = 3;
    const { api } = await open('modified', {
      [BY_ID]: () => ({ status: 200, data: draftOf(state, version) }),
      [DISCARD]: () => {
        state = 'published';
        version = 4;
        return { status: 200, data: { documentId: DOC_ID, version: 4 } };
      },
    });
    await dirtyForm();
    await chooseMenuItem(actions.discard);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(new RegExp(actions.discardDialog.unsavedEdits)),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole('button', { name: actions.discardDialog.confirm }),
    );
    expect(await findToast(actions.discarded)).toBeInTheDocument();
    expect(JSON.parse(String(api.callsTo(DISCARD)[0]?.data))).toEqual({ expectedVersion: 3 });
    expect(await screen.findByText(copy.publishState.published)).toBeInTheDocument();
    expect(screen.getByLabelText('Position')).toHaveValue('Engineer');
  });

  it('offers Reload on a 409 conflict and refetches only on Reload', async () => {
    const { api } = await open('modified', {
      [PUBLISH]: () => ({
        status: 409,
        data: { errorCode: 'DOCUMENT_VERSION_CONFLICT', details: { currentVersion: 5 } },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: actions.publish }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.conflict);
    expect(api.callsTo(BY_ID)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: copy.errors.reload }));
    await waitFor(() => expect(api.callsTo(BY_ID)).toHaveLength(2));
  });

  it('shows the not-modified notice and refetches the state', async () => {
    let state: PublishState = 'modified';
    await open('modified', {
      [BY_ID]: () => ({ status: 200, data: draftOf(state) }),
      [DISCARD]: () => {
        state = 'published';
        return {
          status: 409,
          data: {
            errorCode: 'DOCUMENT_NOT_MODIFIED',
            message: 'The draft has no changes to discard.',
          },
        };
      },
    });
    await screen.findByRole('button', { name: actions.moreActions });
    await chooseMenuItem(actions.discard);
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: actions.discardDialog.confirm,
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.notModified);
    expect(await screen.findByText(copy.publishState.published)).toBeInTheDocument();
  });

  it('shows the forbidden notice on a 403', async () => {
    await open('draft', {
      [PUBLISH]: () => ({ status: 403, data: { errorCode: 'FORBIDDEN' } }),
    });
    await userEvent.click(await screen.findByRole('button', { name: actions.publish }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.forbidden);
  });
});
