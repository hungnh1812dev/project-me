import {
  CONTROL_FOCUS_RING_ONLY_CLASSES,
  FormAlert,
  SortableSheet,
  type SheetColumn,
} from '@abyss/form-commons';
import {
  EmptyState,
  LoadError,
  PageHeader,
  TableCard,
  TableSkeleton,
} from '@components/PageStates';
import { rolePermissionsPath } from '@config/App.routes';
import { useScreenText, type ScreenText } from '@config/locales';
import { isForbidden } from '@features/access/Access.errors';
import type { Role } from '@features/access/api/Access.api';
import { useRolesQuery } from '@features/access/api/Access.queries';
import { useCallerAccess } from '@features/access/useCallerAccess';
import { Link } from 'react-router';

type RolesCopy = ScreenText<'access'>['access']['roles'];

/** `/roles`: every role, highest rank first; opens a role's matrix. */
export function RolesPage() {
  const copy = useScreenText('access').access.roles;
  const roles = useRolesQuery();
  const { isReadOnly } = useCallerAccess();
  const columns = roleColumnsOf(copy, isReadOnly);

  return (
    <div className="grid gap-6">
      <PageHeader title={copy.title} description={copy.description} />
      {roles.isPending ? (
        <TableSkeleton label={copy.loading} columns={columns} />
      ) : roles.isError ? (
        isForbidden(roles.error) ? (
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={copy.loadFailed}
            isRetrying={roles.isFetching}
            onRetry={() => void roles.refetch()}
          />
        )
      ) : roles.data.length === 0 ? (
        <EmptyState title={copy.empty} />
      ) : (
        <TableCard>
          <SortableSheet
            className="rounded-none border-0"
            caption={copy.tableLabel}
            columns={columns}
            rows={roles.data}
            getRowId={(role) => role.slug}
            getRowLabel={(role) => role.name}
          />
        </TableCard>
      )}
    </div>
  );
}

const roleColumnsOf = (copy: RolesCopy, isReadOnly: boolean): readonly SheetColumn<Role>[] => [
  {
    key: 'name',
    header: copy.columns.name,
    rowHeader: true,
    renderCell: (role) => (
      <>
        {isReadOnly ? (
          <span className="font-medium">{role.name}</span>
        ) : (
          <Link
            to={rolePermissionsPath(role.id)}
            aria-label={copy.open(role.name)}
            className={`rounded-item font-medium text-primary underline-offset-4 hover:underline ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
          >
            {role.name}
          </Link>
        )}
        <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
          {role.slug}
        </span>
      </>
    ),
  },
  {
    key: 'rank',
    header: copy.columns.rank,
    align: 'right',
    renderCell: (role) => role.rank,
  },
  ...(isReadOnly
    ? []
    : [
        {
          key: 'accounts',
          header: copy.columns.accounts,
          align: 'right',
          renderCell: (role: Role) => role.accountCount,
        } satisfies SheetColumn<Role>,
      ]),
  {
    key: 'type',
    header: copy.columns.type,
    renderCell: (role) => (role.isSystem ? copy.system : copy.custom),
  },
];
