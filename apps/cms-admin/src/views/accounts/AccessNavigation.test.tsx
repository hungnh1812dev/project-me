import { APP_ROUTES, rolePermissionsPath } from '@config/App.routes';
import type { PermissionRow } from '@features/access/api/Access.api';
import {
  ACCOUNTS,
  adminRole,
  adminUser,
  copy,
  editorRole,
  open,
  ownerRole,
  ROLES,
  rows,
} from '@test/AccountsPage.fixture';
import { findToast, TEST_USER } from '@test/RenderApp.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('navigation', () => {
  it('shows Accounts and Roles to the owner', async () => {
    await open(APP_ROUTES.ROLES, TEST_USER);
    expect(await screen.findByRole('link', { name: copy.nav.accounts })).toBeVisible();
    expect(screen.getByRole('link', { name: copy.nav.roles })).toBeVisible();
  });

  it('hides Roles when the role cannot read roles', async () => {
    await open(
      APP_ROUTES.ACCOUNTS,
      { ...adminUser, role: 'editor' },
      {
        [`GET ${ACCOUNTS.LIST}`]: () => ({ status: 403 }),
      },
    );
    await screen.findByText(copy.accounts.forbidden);
    expect(screen.queryByRole('link', { name: copy.nav.roles })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: copy.nav.accounts })).not.toBeInTheDocument();
  });
});

describe('RolesPage and RolePermissionsPage', () => {
  it('lists roles and opens one', async () => {
    await open(APP_ROUTES.ROLES, TEST_USER);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: copy.roles.open('Editor') }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Editor' })).toBeInTheDocument();
  });

  it('explains the owner role has nothing to configure', async () => {
    await open(rolePermissionsPath(ownerRole.id), TEST_USER);
    expect(await screen.findByText(copy.role.owner)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.role.save })).not.toBeInTheDocument();
  });

  it('edits the matrix and saves the whole permission set', async () => {
    let saved: PermissionRow[] = [];
    const { api } = await open(rolePermissionsPath(editorRole.id), TEST_USER, {
      [`PUT ${ROLES.PERMISSIONS(editorRole.id)}`]: (config) => {
        saved = (JSON.parse(config.data as string) as { permissions: PermissionRow[] }).permissions;
        return { status: 200, data: { ...editorRole, permissions: saved } };
      },
    });
    const user = userEvent.setup();
    const save = await screen.findByRole('button', { name: copy.role.save });
    expect(save).toBeDisabled();

    await user.click(
      screen.getByRole('checkbox', {
        name: copy.matrix.cellLabel('Update', 'article'),
      }),
    );
    expect(screen.getByText(copy.role.unsaved)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: copy.matrix.detailsLabel('article') }));
    const details = await screen.findByRole('group', {
      name: copy.matrix.detailsLabel('article'),
    });
    await user.click(within(details).getAllByRole('radio', { name: copy.fields.some }).at(-1)!);
    expect(within(details).getByText(copy.fields.sensitive)).toBeInTheDocument();
    await user.click(within(details).getByLabelText('title'));

    await user.click(screen.getByRole('button', { name: copy.role.save }));
    expect(await findToast(copy.role.saved)).toBeInTheDocument();
    expect(api.callsTo(`PUT ${ROLES.PERMISSIONS(editorRole.id)}`)).toHaveLength(1);
    expect(saved).toEqual([
      {
        subject: 'article',
        action: 'read',
        readableFields: null,
        writableFields: null,
        conditions: null,
      },
      {
        subject: 'article',
        action: 'update',
        readableFields: null,
        writableFields: ['title'],
        conditions: null,
      },
    ]);
  });

  it('blocks save while conditions are not valid JSON and sends nothing', async () => {
    const { api } = await open(rolePermissionsPath(editorRole.id), TEST_USER);
    const user = userEvent.setup();
    await screen.findByRole('button', { name: copy.role.save });
    await user.click(screen.getByRole('button', { name: copy.matrix.detailsLabel('article') }));
    const details = await screen.findByRole('group', {
      name: copy.matrix.detailsLabel('article'),
    });
    await user.click(within(details).getByText(copy.conditions.summary('Read')));
    await user.type(within(details).getByLabelText(copy.conditions.label('Read')), '{{oops');
    await user.click(screen.getByRole('button', { name: copy.role.save }));
    expect(await screen.findByText(copy.role.conditionsInvalidJson)).toBeInTheDocument();
    expect(api.callsTo(`PUT ${ROLES.PERMISSIONS(editorRole.id)}`)).toHaveLength(0);
  });

  it('marks the rows the server refuses as not held', async () => {
    await open(rolePermissionsPath(editorRole.id), TEST_USER, {
      [`PUT ${ROLES.PERMISSIONS(editorRole.id)}`]: () => ({
        status: 403,
        data: {
          errorCode: 'PERMISSION_NOT_HELD',
          message: 'no',
          details: { indexes: [0] },
        },
      }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('checkbox', {
        name: copy.matrix.cellLabel('Delete', 'article'),
      }),
    );
    await user.click(screen.getByRole('button', { name: copy.role.save }));
    expect(await screen.findByText(copy.errors.permissionNotHeld)).toBeInTheDocument();
  });

  it('is read-only for a role the caller cannot manage, and for callers without roles:update', async () => {
    await open(rolePermissionsPath(adminRole.id), adminUser);
    expect(await screen.findByText(copy.role.readOnlyNoUpdate)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.role.save })).not.toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', {
        name: copy.matrix.cellLabel('Read', 'article'),
      }),
    ).toBeDisabled();
  });

  it('disables system permissions the caller does not hold', async () => {
    await open(
      rolePermissionsPath(editorRole.id),
      {
        ...adminUser,
        role: 'admin',
        rolePermissions: [
          { subject: 'roles', action: 'read', writableFields: null },
          { subject: 'roles', action: 'update', writableFields: null },
          { subject: 'accounts', action: 'read', writableFields: null },
        ],
      },
      {
        [`GET ${ROLES.LIST}`]: () => ({
          status: 200,
          data: {
            data: [
              {
                ...adminRole,
                permissions: rows(['roles', 'read'], ['roles', 'update'], ['accounts', 'read']),
              },
              editorRole,
            ],
          },
        }),
      },
    );
    expect(
      await screen.findByRole('checkbox', {
        name: copy.matrix.cellLabel('Create', 'Accounts'),
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole('checkbox', {
        name: copy.matrix.cellLabel('Read', 'Accounts'),
      }),
    ).toBeEnabled();
  });

  it('says so when the role does not exist', async () => {
    await open(rolePermissionsPath('nope'), TEST_USER);
    expect(await screen.findByText(copy.role.notFound)).toBeInTheDocument();
  });
});
