import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { TEST_USER } from '@test/RenderApp.fixture';
import {
  admin,
  copy,
  lastRequest,
  open,
  SLUG_ERROR,
  SLUG_INVALID,
  startNew,
  VALID,
  VALIDATE,
} from '@test/SchemaBuilderPage.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('SchemaBuilderPage', () => {
  it('starts empty with the two start actions and sends no check', async () => {
    const { api } = await open(TEST_USER);
    expect(await screen.findByRole('heading', { name: copy.title })).toBeVisible();
    expect(screen.getByRole('button', { name: copy.start.importJson })).toBeVisible();
    expect(screen.getByRole('button', { name: copy.start.newType })).toBeVisible();
    expect(api.callsTo(VALIDATE)).toHaveLength(0);
  });

  it('gives the owner one System settings menu item', async () => {
    await open(TEST_USER);
    await screen.findByRole('heading', { name: copy.title });
    const links = screen.getAllByRole('link', { name: EN_TEXT.access.nav.schemaBuilder });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute('href', APP_ROUTES.SCHEMA_BUILDER);
  });

  it('gives a non-owner no menu item', async () => {
    await open(admin);
    await screen.findByText(copy.forbidden);
    expect(
      screen.queryByRole('link', { name: EN_TEXT.access.nav.schemaBuilder }),
    ).not.toBeInTheDocument();
  });

  it('shows the forbidden state to a non-owner and sends no check', async () => {
    const { api } = await open(admin);
    expect(await screen.findByText(copy.forbidden)).toBeVisible();
    expect(screen.queryByRole('button', { name: copy.start.newType })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(api.callsTo(VALIDATE)).toHaveLength(0);
  });

  it('shows a non-owner no owner intro and sends no schema-save request', async () => {
    const status = `GET ${API_ENDPOINTS.CONTENT_TYPES.SCHEMA_SAVE}`;
    const { api } = await open(admin, undefined, {
      [status]: () => ({ status: 403, data: {} }),
    });
    await screen.findByText(copy.forbidden);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(copy.description)).not.toBeInTheDocument();
    expect(screen.queryByText(copy.descriptionWithSave)).not.toBeInTheDocument();
    expect(api.callsTo(status)).toHaveLength(0);
  });

  it('starts a new type with the defaults and checks it in create mode', async () => {
    const { api } = await open(TEST_USER, () => ({ status: 200, data: SLUG_INVALID }));
    await startNew();
    expect(screen.getByLabelText(copy.typeKeys.kind)).toHaveValue('collection');
    expect(screen.getByRole('checkbox', { name: copy.typeKeys.draftAndPublish })).toBeChecked();
    await vi.waitFor(() => expect(api.callsTo(VALIDATE)).toHaveLength(1));
    expect(lastRequest(api)).toMatchObject({
      mode: 'create',
      definition: { slug: '', kind: 'collection', fields: [] },
    });
    const slugField = screen.getByLabelText(new RegExp(copy.typeKeys.slug));
    await vi.waitFor(() =>
      expect(slugField).toHaveAccessibleDescription(expect.stringContaining(SLUG_ERROR)),
    );
    expect(slugField).toBeInvalid();
    expect(screen.getByText(copy.validation.errorCount(1))).toBeVisible();
  });

  it('keeps export off until the current tree checks clean, then offers the next steps', async () => {
    const downloads: string[] = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });
    await open(TEST_USER, (config) => {
      const { definition } = JSON.parse(String(config.data)) as { definition: { slug: string } };
      return { status: 200, data: definition.slug === 'cv-page' ? VALID : SLUG_INVALID };
    });
    await startNew();
    const download = screen.getByRole('button', { name: copy.export.download });
    expect(download).toBeDisabled();
    await userEvent.type(screen.getByLabelText(new RegExp(copy.typeKeys.slug)), 'cv-page');
    expect(download).toBeDisabled();
    await vi.waitFor(() => expect(download).toBeEnabled());
    await userEvent.click(download);
    expect(downloads).toEqual(['cv-page.json']);
    expect(await screen.findByText(copy.export.nextSteps.heading)).toBeVisible();
    await userEvent.type(screen.getByLabelText(copy.typeKeys.displayName), 'CV');
    expect(screen.queryByText(copy.export.nextSteps.heading)).not.toBeInTheDocument();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('asks before starting again over changed work, and keeps it on cancel', async () => {
    await open(TEST_USER);
    await startNew();
    await userEvent.type(screen.getByLabelText(new RegExp(copy.typeKeys.slug)), 'cv-page');
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    const dialog = await screen.findByRole('dialog', { name: copy.restartDialog.title });
    await userEvent.click(within(dialog).getByRole('button', { name: copy.restartDialog.cancel }));
    expect(screen.getByLabelText(new RegExp(copy.typeKeys.slug))).toHaveValue('cv-page');
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    await userEvent.click(await screen.findByRole('button', { name: copy.restartDialog.confirm }));
    expect(screen.getByLabelText(new RegExp(copy.typeKeys.slug))).toHaveValue('');
  });

  it('does not ask before starting again over untouched work', async () => {
    await open(TEST_USER);
    await startNew();
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('imports a file in update mode, even when it has errors, and refuses bad text', async () => {
    const { api } = await open(TEST_USER, () => ({ status: 200, data: SLUG_INVALID }));
    await userEvent.click(await screen.findByRole('button', { name: copy.start.importJson }));
    const box = await screen.findByLabelText(copy.import.textLabel);
    await userEvent.click(box);
    await userEvent.paste('nope');
    await userEvent.click(screen.getByRole('button', { name: copy.import.submit }));
    expect(await screen.findByText(copy.import.refusal.notJson)).toBeVisible();
    expect(screen.getByRole('dialog')).toBeVisible();
    await userEvent.clear(box);
    await userEvent.paste('{"slug":"cv-page","displayName":"CV","fields":[]}');
    await userEvent.click(screen.getByRole('button', { name: copy.import.submit }));
    expect(await screen.findByLabelText(new RegExp(copy.typeKeys.slug))).toHaveValue('cv-page');
    await vi.waitFor(() => expect(api.callsTo(VALIDATE)).toHaveLength(1));
    expect(lastRequest(api)).toMatchObject({ mode: 'update', definition: { slug: 'cv-page' } });
  });

  it('shows Validation unavailable with a retry and keeps export off', async () => {
    let calls = 0;
    const { api } = await open(TEST_USER, () => {
      calls += 1;
      return calls === 1 ? { status: 503 } : { status: 200, data: VALID };
    });
    await startNew();
    expect(await screen.findByText(copy.validation.unavailable)).toBeVisible();
    expect(screen.getByRole('button', { name: copy.export.download })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: copy.validation.retry }));
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: copy.export.download })).toBeEnabled(),
    );
    expect(api.callsTo(VALIDATE)).toHaveLength(2);
  });
});

describe('SchemaBuilderPage: save to the schema folder', () => {
  const SAVE = API_ENDPOINTS.CONTENT_TYPES.SCHEMA_SAVE;
  const saveOn: Record<string, FakeHandler> = {
    [`GET ${SAVE}`]: () => ({ status: 200, data: { enabled: true } }),
  };
  const saveNow = async () => {
    await userEvent.type(screen.getByLabelText(new RegExp(copy.typeKeys.slug)), 'cv-page');
    const action = await screen.findByRole('button', { name: copy.export.save.action });
    await vi.waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    await userEvent.click(
      await screen.findByRole('button', { name: copy.export.save.dialog.confirm }),
    );
  };

  it('counts the tree as exported after a save, until the next change', async () => {
    await open(TEST_USER, undefined, {
      ...saveOn,
      [`POST ${SAVE}`]: () => ({
        status: 200,
        data: { files: ['content/schemas/cv-page/schema.json'], migration: null },
      }),
    });
    await startNew();
    await saveNow();
    expect(await screen.findByText(copy.export.save.result.heading)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(new RegExp(copy.typeKeys.slug)), 'x');
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(await screen.findByRole('dialog', { name: copy.restartDialog.title })).toBeVisible();
  });

  const savedOk: Record<string, FakeHandler> = {
    ...saveOn,
    [`POST ${SAVE}`]: () => ({
      status: 200,
      data: { files: ['content/schemas/cv-page/schema.json'], migration: null },
    }),
  };
  const slugInput = () => screen.getByLabelText(new RegExp(copy.typeKeys.slug));
  const saveBody = (api: Awaited<ReturnType<typeof open>>['api'], index: number) =>
    JSON.parse(String(api.callsTo(`POST ${SAVE}`)[index]?.data)) as { mode: string };
  const saveAgain = async (dialogText: string) => {
    await userEvent.type(screen.getByLabelText(copy.typeKeys.displayName), 'CV');
    const action = await screen.findByRole('button', { name: copy.export.save.action });
    await vi.waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    expect(await screen.findByRole('dialog')).toHaveTextContent(dialogText);
    await userEvent.click(
      await screen.findByRole('button', { name: copy.export.save.dialog.confirm }),
    );
  };

  it('stays in update mode after the first save: replaced wording, mode update, slug read only', async () => {
    const { api } = await open(TEST_USER, undefined, savedOk);
    await startNew();
    await saveNow();
    await screen.findByText(copy.export.save.result.heading);
    expect(slugInput()).toHaveAttribute('readonly');
    expect(slugInput()).not.toBeDisabled();
    expect(slugInput()).toHaveAccessibleDescription(
      expect.stringContaining(copy.typeKeys.slugLockedHint),
    );
    await saveAgain(copy.export.save.dialog.update('cv-page'));
    await vi.waitFor(() => expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(2));
    expect(saveBody(api, 0).mode).toBe('create');
    expect(saveBody(api, 1).mode).toBe('update');
  });

  it('keeps the slug of an import editable and saves it in update mode', async () => {
    const { api } = await open(TEST_USER, undefined, savedOk);
    await userEvent.click(await screen.findByRole('button', { name: copy.start.importJson }));
    await userEvent.click(await screen.findByLabelText(copy.import.textLabel));
    await userEvent.paste('{"slug":"cv-page","displayName":"CV","fields":[]}');
    await userEvent.click(screen.getByRole('button', { name: copy.import.submit }));
    await screen.findByLabelText(new RegExp(copy.typeKeys.slug));
    expect(slugInput()).not.toHaveAttribute('readonly');
    const action = await screen.findByRole('button', { name: copy.export.save.action });
    await vi.waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    await userEvent.click(
      await screen.findByRole('button', { name: copy.export.save.dialog.confirm }),
    );
    await screen.findByText(copy.export.save.result.heading);
    expect(saveBody(api, 0).mode).toBe('update');
  });

  it('resets to create mode with an editable slug on New content type after a save', async () => {
    const { api } = await open(TEST_USER, undefined, savedOk);
    await startNew();
    await saveNow();
    await screen.findByText(copy.export.save.result.heading);
    expect(slugInput()).toHaveAttribute('readonly');
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(slugInput()).not.toHaveAttribute('readonly');
    expect(slugInput()).toHaveValue('');
    await vi.waitFor(() => expect(lastRequest(api).mode).toBe('create'));
  });

  it('turns the leave guard off after a save until the next change', async () => {
    await open(TEST_USER, undefined, savedOk);
    await startNew();
    await saveNow();
    await screen.findByText(copy.export.save.result.heading);
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('open schema', () => {
    const { SCHEMA_FILES, SCHEMA_FILE } = API_ENDPOINTS.CONTENT_TYPES;
    const openable: Record<string, FakeHandler> = {
      ...savedOk,
      [`GET ${SCHEMA_FILES}`]: () => ({
        status: 200,
        data: { schemas: [{ slug: 'cv-page', displayName: 'CV page' }] },
      }),
      [`GET ${SCHEMA_FILE('cv-page')}`]: () => ({
        status: 200,
        data: {
          slug: 'cv-page',
          json: '{"slug":"cv-page","displayName":"CV page","x-extra":{"a":1},"fields":[]}',
        },
      }),
    };
    const openCvPage = async () => {
      await userEvent.click(await screen.findByRole('button', { name: copy.start.openSchema }));
      await userEvent.click(await screen.findByRole('button', { name: /CV page/ }));
      await screen.findByLabelText(new RegExp(copy.typeKeys.slug));
    };

    it('shows no action while the switch is off or the status failed', async () => {
      await open(TEST_USER);
      await screen.findByRole('button', { name: copy.start.newType });
      expect(screen.queryByRole('button', { name: copy.start.openSchema })).toBeNull();
    });

    it('shows no action when the status call failed', async () => {
      await open(TEST_USER, undefined, { [`GET ${SAVE}`]: () => ({ status: 500, data: {} }) });
      await screen.findByRole('button', { name: copy.start.newType });
      expect(screen.queryByRole('button', { name: copy.start.openSchema })).toBeNull();
    });

    it('opens a type with its slug read only, in update mode, saying replaced', async () => {
      const { api } = await open(TEST_USER, undefined, openable);
      await openCvPage();
      expect(slugInput()).toHaveValue('cv-page');
      expect(slugInput()).toHaveAttribute('readonly');
      await saveAgain(copy.export.save.dialog.update('cv-page'));
      await vi.waitFor(() => expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(1));
      const body = saveBody(api, 0) as { mode: string; definition: Record<string, unknown> };
      expect(body.mode).toBe('update');
      expect(body.definition['x-extra']).toEqual({ a: 1 });
    });

    describe('delete content type', () => {
      const { SCHEMA_DELETE } = API_ENDPOINTS.CONTENT_TYPES;
      const deleteCopy = EN_TEXT.schemaDelete;
      const asksFirst: FakeHandler = (config) => {
        const { destructive } = JSON.parse(String(config.data)) as { destructive?: unknown };
        return destructive === undefined
          ? {
              status: 409,
              data: {
                errorCode: 'SCHEMA_SAVE_DESTRUCTIVE',
                details: {
                  changes: [
                    { target: 'cv_page', description: 'Drop table cv_page', kind: 'drop-table' },
                  ],
                  schemaOnlyAllowed: true,
                },
              },
            }
          : {
              status: 200,
              data: {
                files: ['content/schemas/cv-page/schema.json'],
                migration: '0040_cv_page_delete.sql',
              },
            };
      };
      const openWith = async (answer: FakeHandler) => {
        const { api } = await open(TEST_USER, undefined, {
          ...openable,
          [`POST ${SCHEMA_DELETE}`]: answer,
        });
        await openCvPage();
        return api;
      };
      const pressDelete = () =>
        userEvent.click(screen.getByRole('button', { name: deleteCopy.action }));

      it('is offered on an opened type only', async () => {
        await open(TEST_USER, undefined, openable);
        await userEvent.click(await screen.findByRole('button', { name: copy.start.newType }));
        expect(screen.queryByRole('button', { name: deleteCopy.action })).toBeNull();
        await openCvPage();
        expect(screen.getByRole('button', { name: deleteCopy.action })).toBeInTheDocument();
      });

      it('lists the tables first, deletes on the choice and returns to the start', async () => {
        const api = await openWith(asksFirst);
        await pressDelete();
        const dialog = await screen.findByRole('dialog', { name: deleteCopy.dialog.title });
        expect(dialog).toHaveTextContent('Drop table cv_page');
        expect(dialog).toHaveTextContent(deleteCopy.dialog.intro('CV page', 'cv-page'));
        expect(dialog).toHaveTextContent(deleteCopy.dialog.hintPermissions);
        await userEvent.click(screen.getByRole('button', { name: deleteCopy.dialog.apply }));

        expect(await screen.findByRole('heading', { name: deleteCopy.result })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: deleteCopy.result })).toHaveFocus();
        expect(screen.getByText(/0040_cv_page_delete\.sql/)).toBeInTheDocument();
        expect(screen.queryByLabelText(new RegExp(copy.typeKeys.slug))).toBeNull();
        const calls = api.callsTo(`POST ${SCHEMA_DELETE}`);
        expect(calls.map((call) => JSON.parse(String(call.data)) as unknown)).toEqual([
          { slug: 'cv-page' },
          { slug: 'cv-page', destructive: { action: 'apply', targets: ['cv_page'] } },
        ]);
      });

      it('keeps the work on Cancel and gives the focus back', async () => {
        const api = await openWith(asksFirst);
        await pressDelete();
        await userEvent.click(
          await screen.findByRole('button', { name: deleteCopy.dialog.cancel }),
        );
        await vi.waitFor(() =>
          expect(screen.getByRole('button', { name: deleteCopy.action })).toHaveFocus(),
        );
        expect(slugInput()).toHaveValue('cv-page');
        expect(api.callsTo(`POST ${SCHEMA_DELETE}`)).toHaveLength(1);
      });

      it.each([
        ['SCHEMA_FOLDER_PENDING', 409, deleteCopy.pending],
        ['SCHEMA_FILE_NOT_FOUND', 404, deleteCopy.notFound],
        ['SCHEMA_SAVE_FAILED', 500, deleteCopy.failed],
      ])('says why on %s and keeps the work', async (errorCode, status, text) => {
        await openWith(() => ({ status, data: { errorCode } }));
        await pressDelete();
        expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
        expect(slugInput()).toHaveValue('cv-page');
      });
    });

    it('keeps an unknown key in Copy JSON', async () => {
      const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      await open(TEST_USER, undefined, openable);
      await openCvPage();
      const copyButton = screen.getByRole('button', { name: copy.export.copy });
      await vi.waitFor(() => expect(copyButton).toBeEnabled());
      await userEvent.click(copyButton);
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const copied = JSON.parse(writeText.mock.calls[0]?.[0] ?? '') as Record<string, unknown>;
      expect(copied['x-extra']).toEqual({ a: 1 });
    });

    it('counts the opened tree as unchanged: no leave prompt on New content type', async () => {
      await open(TEST_USER, undefined, openable);
      await openCvPage();
      await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(slugInput()).not.toHaveAttribute('readonly');
    });

    it('asks to start again first over unsaved work', async () => {
      await open(TEST_USER, undefined, openable);
      await startNew();
      await userEvent.type(slugInput(), 'x');
      await userEvent.click(screen.getByRole('button', { name: copy.start.openSchema }));
      expect(await screen.findByRole('dialog', { name: copy.restartDialog.title })).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: copy.restartDialog.confirm }));
      expect(await screen.findByRole('dialog', { name: copy.openSchema.title })).toBeVisible();
    });
  });

  it('shows the errors of a refused save in the list and on the canvas, keeps the work and the guard, until the tree changes', async () => {
    await open(TEST_USER, undefined, {
      ...saveOn,
      [`POST ${SAVE}`]: () => ({
        status: 422,
        data: {
          errorCode: 'SCHEMA_INVALID',
          message: 'invalid',
          details: {
            errors: [{ path: ['fields', 0, 'name'], rule: 'name-clash', message: 'Name clashes' }],
          },
        },
      }),
    });
    await startNew();
    await userEvent.click(screen.getByRole('button', { name: copy.fields.addField }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: copy.fieldGroups.textInput }),
    );
    await userEvent.click(await screen.findByRole('button', { name: copy.property.done }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await saveNow();
    expect(await screen.findByText('Name clashes')).toBeVisible();
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: copy.row.select('field1') })).toHaveTextContent(
        copy.row.hasErrors,
      ),
    );
    expect(screen.getByLabelText(new RegExp(copy.typeKeys.slug))).toHaveValue('cv-page');
    await userEvent.click(screen.getByRole('button', { name: copy.start.newType }));
    expect(await screen.findByRole('dialog', { name: copy.restartDialog.title })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: copy.restartDialog.cancel }));
    await userEvent.type(screen.getByLabelText(copy.typeKeys.displayName), 'CV');
    await vi.waitFor(() => expect(screen.queryByText('Name clashes')).not.toBeInTheDocument());
  });
});
