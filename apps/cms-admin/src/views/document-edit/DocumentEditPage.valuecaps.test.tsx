import { API_ENDPOINTS } from '@config/Api.endpoints';
import { contentEditPath } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import { VALUE_CAPS } from '@features/content/Content.constants';
import { CV_PAGE_TYPE } from '@test/CvPage.fixture';
import { createTestServices, findToast, renderInApp, TEST_USER } from '@test/RenderApp.fixture';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import { DocumentEditPage } from './DocumentEditPage';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { CONTENT_TYPES, DOCUMENTS, ROLES } = API_ENDPOINTS;
const copy = EN_TEXT.content;
const SLUG = 'cv-page';
const DOC_ID = 'doc_1';
const ONE_DOCUMENT = DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID);
const LIMIT = VALUE_CAPS.textMaxLength;
const OVER_CAP = 'x'.repeat(LIMIT + 1);
const countFormat = new Intl.NumberFormat();
const TOO_LONG = copy.valueCaps.tooLong(countFormat.format(LIMIT), countFormat.format(LIMIT + 1));

const skillOf = (id: string, skill: string) => ({
  componentUid: `00000000-0000-4000-8000-00000000000${id}`,
  values: { skill },
  components: {},
});

async function openDocument(values: Record<string, unknown>, skills: unknown[] = []) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [`GET ${ROLES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: () => ({ status: 200, data: CV_PAGE_TYPE }),
    [`GET ${ONE_DOCUMENT}`]: () => ({
      status: 200,
      data: {
        documentId: DOC_ID,
        version: 3,
        values: { position: 'Engineer', isMain: false, name: 'Acme', summary: null, ...values },
        components: { skills },
        _maskedFields: [],
      },
    }),
    [`PUT ${ONE_DOCUMENT}`]: () => ({ status: 200, data: { documentId: DOC_ID, version: 4 } }),
  });
  await services.session.restore();
  renderInApp(
    services,
    <Routes>
      <Route path="/content/:slug/:documentId" element={<DocumentEditPage />} />
    </Routes>,
    { entries: [contentEditPath(SLUG, DOC_ID)], index: 0 },
  );
  await screen.findByLabelText('Position');
  return { saves: () => api.callsTo(`PUT ${ONE_DOCUMENT}`) };
}

const save = () => userEvent.click(screen.getByRole('button', { name: copy.save }));

describe('DocumentEditPage: value caps (D28 point 2)', () => {
  it('shows the cap on blur, keeps the typed text and sends nothing on save', async () => {
    const { saves } = await openDocument({});
    const position = screen.getByLabelText('Position');
    fireEvent.change(position, { target: { value: OVER_CAP } });
    fireEvent.blur(position);
    expect(await screen.findByText(TOO_LONG)).toBeInTheDocument();
    expect(position).toHaveValue(OVER_CAP);

    await save();
    await waitFor(() => expect(position).toHaveFocus());
    expect(position).toHaveAttribute('aria-invalid', 'true');
    expect(saves()).toHaveLength(0);

    fireEvent.change(position, { target: { value: OVER_CAP.slice(1) } });
    await waitFor(() => expect(screen.queryByText(TOO_LONG)).toBeNull());
    await save();
    expect(await findToast(copy.saved)).toBeInTheDocument();
    expect(saves()).toHaveLength(1);
  });

  it('opens the item that holds an over-cap value and names the field there', async () => {
    const { saves } = await openDocument({}, [skillOf('a', 'React')]);
    const toggle = screen.getByRole('button', { name: /^(Skills 1|1: )/ });
    await userEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Skill', { selector: 'input' }), {
      target: { value: OVER_CAP },
    });
    await userEvent.click(toggle);
    await save();
    expect(await screen.findByText(TOO_LONG)).toBeInTheDocument();
    expect(saves()).toHaveLength(0);
  });

  it('saves another field while an old over-cap value is left as it was', async () => {
    const { saves } = await openDocument({ position: OVER_CAP }, [skillOf('a', OVER_CAP)]);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Beta' } });
    await save();
    expect(await findToast(copy.saved)).toBeInTheDocument();
    expect(saves()).toHaveLength(1);
    expect(screen.queryByText(TOO_LONG)).toBeNull();
  });

  it('refuses an old over-cap value when its list changed, since the list is sent whole', async () => {
    const { saves } = await openDocument({}, [skillOf('a', OVER_CAP), skillOf('b', 'Go')]);
    await userEvent.click(screen.getByRole('button', { name: /^(Skills 2|2: )/ }));
    const [, second] = screen.getAllByLabelText('Skill', { selector: 'input' });
    fireEvent.change(second as HTMLElement, { target: { value: 'Rust' } });
    await save();
    expect(await screen.findByText(TOO_LONG)).toBeInTheDocument();
    expect(saves()).toHaveLength(0);
  });
});
