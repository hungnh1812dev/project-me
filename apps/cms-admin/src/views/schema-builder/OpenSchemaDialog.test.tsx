import { API_ENDPOINTS } from '@configs/Api.endpoints';
import { EN_TEXT } from '@configs/locales/en';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderInApp } from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { OpenSchemaDialog } from './OpenSchemaDialog';

const copy = EN_TEXT.schemaBuilder.openSchema;
const importCopy = EN_TEXT.schemaBuilder.import;
const { SCHEMA_FILES, SCHEMA_FILE } = API_ENDPOINTS.CONTENT_TYPES;
const LIST = `GET ${SCHEMA_FILES}`;
const fileRoute = (slug: string) => `GET ${SCHEMA_FILE(slug)}`;

const entries = [
  { slug: 'cv-page', displayName: 'CV page' },
  { slug: 'notes', displayName: null },
];

function show(handlers: Record<string, FakeHandler>) {
  const onLoad = vi.fn<(tree: { fields: readonly unknown[] }) => void>();
  const onClose = vi.fn<() => void>();
  const { services } = createTestServices(handlers);
  renderInApp(
    services,
    <OpenSchemaDialog onLoad={onLoad} onClose={onClose} onCloseAutoFocus={() => undefined} />,
  );
  return { onLoad, onClose };
}

describe('OpenSchemaDialog', () => {
  it('announces the loading state of the list', async () => {
    show({ [LIST]: () => new Promise(() => undefined) });
    expect(await screen.findByRole('status')).toHaveTextContent(copy.loading);
  });

  it('lists the files in the order received, by display name and slug', async () => {
    show({ [LIST]: () => ({ status: 200, data: { schemas: entries } }) });
    const items = await screen.findAllByRole('button', { name: /cv-page|notes/ });
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('CV page');
    expect(items[0]).toHaveTextContent('cv-page');
    expect(items[1]).toHaveTextContent('notes');
  });

  it('says so when the folder holds no content type', async () => {
    show({ [LIST]: () => ({ status: 200, data: { schemas: [] } }) });
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('shows the folder as unavailable and refetches on retry', async () => {
    let calls = 0;
    show({
      [LIST]: () => {
        calls += 1;
        return calls === 1
          ? { status: 500, data: { errorCode: 'SCHEMA_READ_FAILED', message: 'x' } }
          : { status: 200, data: { schemas: entries } };
      },
    });
    expect(await screen.findByText(copy.unavailable)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByRole('button', { name: /notes/ })).toBeVisible();
  });

  it('loads the chosen file as a parsed tree', async () => {
    const { onLoad } = show({
      [LIST]: () => ({ status: 200, data: { schemas: entries } }),
      [fileRoute('cv-page')]: () => ({
        status: 200,
        data: {
          slug: 'cv-page',
          json: '{"slug":"cv-page","fields":[{"name":"title","type":"string"}]}',
        },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: /CV page/ }));
    await vi.waitFor(() => expect(onLoad).toHaveBeenCalledTimes(1));
    expect(onLoad.mock.calls[0]?.[0].fields).toHaveLength(1);
  });

  it('keeps the dialog open with the import message when the file is refused', async () => {
    const { onLoad, onClose } = show({
      [LIST]: () => ({ status: 200, data: { schemas: entries } }),
      [fileRoute('notes')]: () => ({ status: 200, data: { slug: 'notes', json: 'nope' } }),
    });
    await userEvent.click(await screen.findByRole('button', { name: /notes/ }));
    expect(await screen.findByText(importCopy.refusal.notJson)).toBeVisible();
    expect(onLoad).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows unavailable with a retry when the file call fails', async () => {
    let calls = 0;
    const { onLoad } = show({
      [LIST]: () => ({ status: 200, data: { schemas: entries } }),
      [fileRoute('notes')]: () => {
        calls += 1;
        return calls === 1
          ? { status: 500, data: { errorCode: 'SCHEMA_READ_FAILED', message: 'x' } }
          : { status: 200, data: { slug: 'notes', json: '{"slug":"notes","fields":[]}' } };
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /notes/ }));
    expect(await screen.findByText(copy.unavailable)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: copy.retry }));
    await vi.waitFor(() => expect(onLoad).toHaveBeenCalledTimes(1));
  });

  it('closes on Cancel', async () => {
    const { onClose } = show({ [LIST]: () => ({ status: 200, data: { schemas: entries } }) });
    await userEvent.click(await screen.findByRole('button', { name: copy.cancel }));
    expect(onClose).toHaveBeenCalled();
  });
});
