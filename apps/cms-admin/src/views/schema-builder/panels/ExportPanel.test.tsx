import { useState } from 'react';
import { API_ENDPOINTS } from '@config/Api.endpoints';
import { EN_TEXT } from '@config/locales/en';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderInApp } from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { createNewSchemaTree, type SchemaTree } from '../canvas/SchemaTree.reducer';
import { ExportPanel } from './ExportPanel';

const copy = EN_TEXT.schemaBuilder.export;
const VALID = { valid: true, errors: [] };
const tree: SchemaTree = { ...createNewSchemaTree(), slug: 'cv-page', changedSinceSnapshot: true };

const SAVE = API_ENDPOINTS.CONTENT_TYPES.SCHEMA_SAVE;
const saveCopy = copy.save;
/** The page clears the flag once a save reports as exported. */
const SAVED_TREE: SchemaTree = { ...tree, changedSinceSnapshot: false };

function show(
  props: Partial<Parameters<typeof ExportPanel>[0]> = {},
  handlers: Record<string, FakeHandler> = {},
) {
  const onExported = vi.fn<() => void>();
  const onSaved = vi.fn<() => void>();
  const onSaveInvalid = vi.fn<(tree: SchemaTree, errors: unknown[]) => void>();
  const { api, services } = createTestServices(handlers);
  const view = renderInApp(
    services,
    <ExportPanel
      tree={tree}
      status="checked"
      validation={VALID}
      isResultCurrent
      mode="create"
      onExported={onExported}
      onSaved={onSaved}
      onSaveInvalid={onSaveInvalid}
      {...props}
    />,
  );
  return { onExported, onSaved, onSaveInvalid, api, ...view };
}

const saveOn = (): Record<string, FakeHandler> => ({
  [`GET ${SAVE}`]: () => ({ status: 200, data: { enabled: true } }),
});
const saveButton = () => screen.findByRole('button', { name: saveCopy.action });
const confirm = async () => {
  await userEvent.click(await saveButton());
  await userEvent.click(await screen.findByRole('button', { name: saveCopy.dialog.confirm }));
};
const refuse =
  (status: number, errorCode: string, details: unknown = {}): FakeHandler =>
  () => ({
    status,
    data: { errorCode, message: 'refused', details },
  });

const exportButtons = () => [
  screen.getByRole('button', { name: copy.copy }),
  screen.getByRole('button', { name: copy.download }),
];

describe('ExportPanel', () => {
  it.each([
    ['checking', { status: 'checking', isResultCurrent: false }, copy.reason.checking],
    ['unavailable', { status: 'unavailable', isResultCurrent: false }, copy.reason.unavailable],
    ['invalid', { validation: { valid: false, errors: [] } }, copy.reason.invalid],
    ['stale', { isResultCurrent: false }, copy.reason.checking],
  ] as [string, Partial<Parameters<typeof ExportPanel>[0]>, string][])(
    'is off while %s, with the reason',
    async (_name, props, reason) => {
      show(props);
      await screen.findByText(reason);
      for (const button of exportButtons()) expect(button).toBeDisabled();
    },
  );

  it('is on for a current result without errors', async () => {
    show();
    await screen.findByRole('button', { name: copy.copy });
    for (const button of exportButtons()) expect(button).toBeEnabled();
  });

  it('copies the JSON, then shows the next steps and reports the export', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { onExported, onSaved } = show();
    await userEvent.click(await screen.findByRole('button', { name: copy.copy }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^\{\n {2}"slug": "cv-page"/));
    expect(writeText.mock.calls[0]?.[0]).toMatch(/\n$/);
    expect(onExported).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows the next steps after an export, until the tree changes again', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: {
        writeText: vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
      },
    });
    function Harness() {
      const [current, setCurrent] = useState(tree);
      return (
        <>
          <button onClick={() => setCurrent({ ...current, changedSinceSnapshot: true })}>
            edit
          </button>
          <ExportPanel
            tree={current}
            status="checked"
            validation={VALID}
            isResultCurrent
            mode="create"
            onSaveInvalid={() => undefined}
            onExported={() => setCurrent({ ...current, changedSinceSnapshot: false })}
          />
        </>
      );
    }
    renderInApp(createTestServices().services, <Harness />);
    expect(screen.queryByText(copy.nextSteps.heading)).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: copy.copy }));
    expect(await screen.findByText(copy.nextSteps.heading)).toBeVisible();
    expect(screen.getByText(copy.nextSteps.saveFile(tree.slug))).toBeVisible();
    for (const step of copy.nextSteps.steps) expect(screen.getByText(step)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'edit' }));
    expect(screen.queryByText(copy.nextSteps.heading)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('downloads <slug>.json and revokes the Blob URL', async () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:schema');
    const revokeObjectURL = vi.fn<(url: string) => void>();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const downloads: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });
    const { onExported } = show();
    await userEvent.click(await screen.findByRole('button', { name: copy.download }));
    expect(downloads).toEqual(['cv-page.json']);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:schema');
    expect(onExported).toHaveBeenCalledOnce();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('tells the user when the browser blocks copying', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: {
        writeText: vi.fn<(text: string) => Promise<void>>().mockRejectedValue(new Error('blocked')),
      },
    });
    const { onExported } = show();
    await userEvent.click(await screen.findByRole('button', { name: copy.copy }));
    expect(await screen.findByText(copy.copyFailed)).toBeVisible();
    expect(onExported).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  describe('save to the schema folder', () => {
    it.each([
      ['no status answer', {}],
      ['a failed status', { [`GET ${SAVE}`]: () => ({ status: 500 }) }],
      ['the switch off', { [`GET ${SAVE}`]: () => ({ status: 200, data: { enabled: false } }) }],
    ] as [string, Record<string, FakeHandler>][])(
      'shows no action for %s',
      async (_n, handlers) => {
        show({}, handlers);
        await screen.findByRole('button', { name: copy.copy });
        await waitFor(() => expect(screen.queryByText(saveCopy.action)).not.toBeInTheDocument());
      },
    );

    it.each([
      ['checking', { status: 'checking', isResultCurrent: false }, copy.reason.checking],
      ['stale', { isResultCurrent: false }, copy.reason.checking],
      ['failed', { validation: { valid: false, errors: [] } }, copy.reason.invalid],
    ] as [string, Partial<Parameters<typeof ExportPanel>[0]>, string][])(
      'is disabled while the check is %s, with the reason',
      async (_n, props, reason) => {
        show(props, saveOn());
        expect(await saveButton()).toBeDisabled();
        expect(screen.getByText(reason)).toBeVisible();
      },
    );

    it.each([
      ['create', saveCopy.dialog.create('cv-page')],
      ['update', saveCopy.dialog.update('cv-page')],
    ] as const)('names the file and the %s outcome in the confirmation', async (mode, text) => {
      show({ mode }, saveOn());
      await userEvent.click(await saveButton());
      const dialog = await screen.findByRole('dialog', { name: saveCopy.dialog.title });
      expect(dialog).toHaveTextContent(text);
      expect(dialog).toHaveTextContent('content/schemas/cv-page/schema.json');
      expect(dialog).toHaveTextContent(saveCopy.dialog.migration);
    });

    it('closes on Escape and gives focus back to the action', async () => {
      const { api } = show({}, saveOn());
      const action = await saveButton();
      await userEvent.click(action);
      await screen.findByRole('dialog');
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(action).toHaveFocus());
      expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(0);
    });

    it('sends the definition once with the mode, then lists the files, migration and steps', async () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { api, onExported, onSaved } = show(
        { mode: 'update', tree: SAVED_TREE },
        {
          ...saveOn(),
          [`POST ${SAVE}`]: async () => {
            await gate;
            return {
              status: 200,
              data: {
                files: [
                  'content/schemas/cv-page/schema.json',
                  'content/migrations/0004_cv_page_update.sql',
                ],
                migration: '0004_cv_page_update.sql',
              },
            };
          },
        },
      );
      await userEvent.click(await saveButton());
      const confirmButton = await screen.findByRole('button', { name: saveCopy.dialog.confirm });
      await userEvent.click(confirmButton);
      await waitFor(() => expect(confirmButton).toBeDisabled());
      await userEvent.click(confirmButton);
      release();
      expect(await screen.findByText(saveCopy.result.heading)).toBeVisible();
      expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(1);
      const body = JSON.parse(String(api.callsTo(`POST ${SAVE}`)[0]?.data)) as { mode: string };
      expect(body.mode).toBe('update');
      expect(screen.getByText('content/schemas/cv-page/schema.json')).toBeVisible();
      expect(screen.getByText(saveCopy.result.migration('0004_cv_page_update.sql'))).toBeVisible();
      for (const step of saveCopy.result.nextSteps) expect(screen.getByText(step)).toBeVisible();
      expect(screen.queryByText(copy.nextSteps.saveFile('cv-page'))).not.toBeInTheDocument();
      expect(onExported).toHaveBeenCalledOnce();
      expect(onSaved).toHaveBeenCalledOnce();
    });

    it('says when no migration was needed', async () => {
      show(
        { tree: SAVED_TREE },
        {
          ...saveOn(),
          [`POST ${SAVE}`]: () => ({
            status: 200,
            data: { files: ['a/schema.json'], migration: null },
          }),
        },
      );
      await confirm();
      expect(await screen.findByText(saveCopy.result.noMigration)).toBeVisible();
    });

    it.each([
      ['SCHEMA_SAVE_OFF', 404],
      ['SCHEMA_FOLDER_PENDING', 409],
      ['SCHEMA_FILE_EXISTS', 409],
      ['SCHEMA_FILE_NOT_FOUND', 404],
      ['SCHEMA_SAVE_BUSY', 409],
      ['SCHEMA_SAVE_FAILED', 500],
    ] as const)('shows the message of %s and does not count as exported', async (code, status) => {
      const { onExported, onSaved, onSaveInvalid } = show(
        {},
        { ...saveOn(), [`POST ${SAVE}`]: refuse(status, code) },
      );
      await confirm();
      expect(await screen.findByText(saveCopy.refusal.message[code])).toBeVisible();
      expect(screen.queryByText(saveCopy.result.heading)).not.toBeInTheDocument();
      expect(onExported).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
      expect(onSaveInvalid).not.toHaveBeenCalled();
    });

    describe('a destructive refusal', () => {
      const dropTitle = {
        target: 'cv_page.title',
        description: 'drop column cv_page.title',
        kind: 'drop-column',
      };
      const dropSummary = {
        target: 'cv_page.summary',
        description: 'drop column cv_page.summary',
        kind: 'drop-column',
      };
      const destructiveCopy = saveCopy.destructive;
      const SAVED = {
        status: 200,
        data: { files: ['content/schemas/cv-page/schema.json'], migration: '0005_cv.sql' },
      };
      const bodyOfCall = (api: ReturnType<typeof show>['api'], index: number) =>
        JSON.parse(String(api.callsTo(`POST ${SAVE}`)[index]?.data)) as Record<string, unknown>;
      /** First call refused as destructive, the next ones answered by `after`. */
      const refuseOnce = (
        after: FakeHandler,
        details: unknown = { changes: [dropTitle], schemaOnlyAllowed: true },
      ) =>
        (() => {
          let calls = 0;
          return (request: Parameters<FakeHandler>[0]) =>
            (calls++ === 0 ? refuse(409, 'SCHEMA_SAVE_DESTRUCTIVE', details) : after)(request);
        })();
      const openDialog = async () => {
        await confirm();
        return screen.findByRole('dialog', { name: destructiveCopy.title });
      };

      it('opens the dialog with the changes instead of the refusal panel', async () => {
        show({}, { ...saveOn(), [`POST ${SAVE}`]: refuseOnce(() => SAVED) });
        const dialog = await openDialog();
        expect(dialog).toHaveTextContent('drop column cv_page.title');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(
          screen.queryByRole('dialog', { name: saveCopy.dialog.title }),
        ).not.toBeInTheDocument();
      });

      it.each([
        ['apply', destructiveCopy.apply],
        ['schema-only', destructiveCopy.schemaOnly],
      ] as const)('sends the same request again with the %s action', async (action, label) => {
        const { api, onSaved, onExported } = show(
          { mode: 'update', tree: SAVED_TREE },
          {
            ...saveOn(),
            [`POST ${SAVE}`]: refuseOnce(() => SAVED, {
              changes: [dropTitle, dropSummary],
              schemaOnlyAllowed: true,
            }),
          },
        );
        await openDialog();
        await userEvent.click(screen.getByRole('button', { name: label }));
        expect(await screen.findByText(saveCopy.result.heading)).toBeVisible();
        const first = bodyOfCall(api, 0);
        const second = bodyOfCall(api, 1);
        expect(first).not.toHaveProperty('destructive');
        expect(second).toEqual({
          ...first,
          destructive: { action, targets: ['cv_page.title', 'cv_page.summary'] },
        });
        expect(second.mode).toBe('update');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(onSaved).toHaveBeenCalledOnce();
        expect(onExported).toHaveBeenCalledOnce();
      });

      it('replaces the list when the confirmation is answered as destructive again', async () => {
        const { api } = show(
          {},
          {
            ...saveOn(),
            [`POST ${SAVE}`]: refuseOnce(
              refuse(409, 'SCHEMA_SAVE_DESTRUCTIVE', {
                changes: [dropSummary],
                schemaOnlyAllowed: false,
              }),
            ),
          },
        );
        await openDialog();
        await userEvent.click(screen.getByRole('button', { name: destructiveCopy.apply }));
        const dialog = await screen.findByText('drop column cv_page.summary');
        expect(dialog).toBeVisible();
        expect(screen.queryByText('drop column cv_page.title')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: destructiveCopy.schemaOnly })).toBeDisabled();
        expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(2);
      });

      it('closes the dialog and shows another refusal as the panel', async () => {
        show(
          {},
          {
            ...saveOn(),
            [`POST ${SAVE}`]: refuseOnce(refuse(409, 'SCHEMA_FOLDER_PENDING')),
          },
        );
        await openDialog();
        await userEvent.click(screen.getByRole('button', { name: destructiveCopy.apply }));
        expect(
          await screen.findByText(saveCopy.refusal.message.SCHEMA_FOLDER_PENDING),
        ).toBeVisible();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      it('sends nothing on Cancel and gives focus back to the save action', async () => {
        const { api, onSaved } = show(
          {},
          { ...saveOn(), [`POST ${SAVE}`]: refuseOnce(() => SAVED) },
        );
        await openDialog();
        await userEvent.click(screen.getByRole('button', { name: destructiveCopy.cancel }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        await waitFor(() =>
          expect(screen.getByRole('button', { name: saveCopy.action })).toHaveFocus(),
        );
        expect(api.callsTo(`POST ${SAVE}`)).toHaveLength(1);
        expect(onSaved).not.toHaveBeenCalled();
      });

      it.each([
        ['no change', { changes: [], schemaOnlyAllowed: true }],
        ['a malformed change', { changes: [{ description: 'x' }], schemaOnlyAllowed: true }],
      ])('shows the refusal message for %s', async (_n, details) => {
        show(
          {},
          { ...saveOn(), [`POST ${SAVE}`]: refuse(409, 'SCHEMA_SAVE_DESTRUCTIVE', details) },
        );
        await confirm();
        expect(
          await screen.findByText(saveCopy.refusal.message.SCHEMA_SAVE_DESTRUCTIVE),
        ).toBeVisible();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });

    it('hands the errors of a 422 to the page', async () => {
      const errors = [{ path: ['slug'], rule: 'slug-format', message: 'Slug is taken' }];
      const { onSaveInvalid } = show(
        {},
        {
          ...saveOn(),
          [`POST ${SAVE}`]: refuse(422, 'SCHEMA_INVALID', { errors }),
        },
      );
      await confirm();
      expect(await screen.findByText(saveCopy.refusal.message.SCHEMA_INVALID)).toBeVisible();
      expect(onSaveInvalid).toHaveBeenCalledWith(tree, errors);
    });

    it('shows a generic message when the call fails without a code', async () => {
      show({}, { ...saveOn(), [`POST ${SAVE}`]: () => 'network-error' });
      await confirm();
      expect(await screen.findByText(saveCopy.refusal.unknown)).toBeVisible();
    });
  });
});
