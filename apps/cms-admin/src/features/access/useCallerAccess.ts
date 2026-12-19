import { useCurrentUser, useReviewerSession } from '../auth';
import {
  CONTENT_WILDCARD_SUBJECT,
  OWNER_ROLE_SLUG,
  type PermissionAction,
} from './Access.constants';
import type { Role } from './api/Access.api';
import { useRolesQuery } from './api/Access.queries';

/**
 * What the signed-in account may do on system subjects, for hiding actions.
 * Derived from its own role's rows in `GET /roles`; the owner may
 * do everything. Only a UI hint: cms-api enforces every rule itself.
 */
export interface CallerAccess {
  /** True for a reviewer session: it only reads, so lists show no link or action to change anything. */
  isReadOnly: boolean;
  /** False until the roles answer is in (nothing is shown meanwhile). */
  isReady: boolean;
  isOwner: boolean;
  can: (subject: string, action: PermissionAction) => boolean;
  /**
   * True when the caller holds `update` on the content type (or the content
   * wildcard) with write access to every named root field. Discard needs it.
   * Only a UI hint: cms-api decides.
   */
  canWriteEveryField: (subject: string, fieldNames: readonly string[]) => boolean;
}

const NOTHING: CallerAccess['can'] = () => false;
const EVERYTHING: CallerAccess['can'] = () => true;
const NO_FIELDS: CallerAccess['canWriteEveryField'] = () => false;
const EVERY_FIELD: CallerAccess['canWriteEveryField'] = () => true;

/**
 * Pure part: `roles` undefined = unknown (still loading, failed, or the
 * caller lacks `roles:read`), which allows nothing for non-owners.
 */
export function callerAccessOf(
  roleSlug: string | undefined,
  roles: readonly Role[] | undefined,
): Omit<CallerAccess, 'isReady' | 'isReadOnly'> {
  if (roleSlug === OWNER_ROLE_SLUG)
    return { isOwner: true, can: EVERYTHING, canWriteEveryField: EVERY_FIELD };
  const own = roles?.find((role) => role.slug === roleSlug);
  if (own === undefined) return { isOwner: false, can: NOTHING, canWriteEveryField: NO_FIELDS };
  const held = new Set(own.permissions.map((row) => `${row.subject}:${row.action}`));
  return {
    isOwner: false,
    can: (subject, action) => held.has(`${subject}:${action}`),
    canWriteEveryField: (subject, fieldNames) => {
      const updateRows = own.permissions.filter(
        (row) =>
          row.action === 'update' &&
          (row.subject === subject || row.subject === CONTENT_WILDCARD_SUBJECT),
      );
      if (updateRows.some((row) => row.writableFields === null)) return true;
      const writable = new Set(updateRows.flatMap((row) => row.writableFields ?? []));
      return updateRows.length > 0 && fieldNames.every((name) => writable.has(name));
    },
  };
}

/**
 * A reviewer reads exactly the subjects its entry or renewal named (RV-6); it
 * never asks `GET /roles` for its own rights.
 */
export function reviewerAccessOf(
  readableSubjects: readonly string[],
): Omit<CallerAccess, 'isReady' | 'isReadOnly'> {
  const readable = new Set(readableSubjects);
  return {
    isOwner: false,
    can: (subject, action) => action === 'read' && readable.has(subject),
    canWriteEveryField: NO_FIELDS,
  };
}

export function useCallerAccess(): CallerAccess {
  const user = useCurrentUser();
  const { isReviewer, readableSubjects } = useReviewerSession();
  const roles = useRolesQuery({ enabled: !isReviewer });
  if (isReviewer) return { isReady: true, isReadOnly: true, ...reviewerAccessOf(readableSubjects) };
  const isOwner = user?.role === OWNER_ROLE_SLUG;
  return {
    isReady: isOwner || !roles.isPending,
    isReadOnly: false,
    ...callerAccessOf(user?.role, roles.data),
  };
}
