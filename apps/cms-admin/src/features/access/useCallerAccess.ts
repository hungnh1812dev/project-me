import { useCurrentUser, useReviewerSession, type OwnRolePermission } from '../auth';
import {
  CONTENT_WILDCARD_SUBJECT,
  OWNER_ROLE_SLUG,
  type PermissionAction,
} from './Access.constants';

/**
 * What the signed-in account may do on system subjects, for hiding actions.
 * Derived from the rows of its own role that `GET /auth/me` carries in the
 * session (ADM-15); the owner may do everything. Only a UI hint: cms-api enforces every rule itself.
 */
export interface CallerAccess {
  /** True for a reviewer session: it only reads, so lists show no link or action to change anything. */
  isReadOnly: boolean;
  /** False until the session user is loaded (nothing is shown meanwhile). */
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

/** Pure part: the owner holds everything; any other role holds exactly its own rows. */
export function callerAccessOf(
  roleSlug: string | undefined,
  rows: readonly OwnRolePermission[],
): Omit<CallerAccess, 'isReady' | 'isReadOnly'> {
  if (roleSlug === OWNER_ROLE_SLUG)
    return { isOwner: true, can: EVERYTHING, canWriteEveryField: EVERY_FIELD };
  if (rows.length === 0) return { isOwner: false, can: NOTHING, canWriteEveryField: NO_FIELDS };
  const held = new Set(rows.map((row) => `${row.subject}:${row.action}`));
  return {
    isOwner: false,
    can: (subject, action) => held.has(`${subject}:${action}`),
    canWriteEveryField: (subject, fieldNames) => {
      const updateRows = rows.filter(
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
 * never reads its own rights from a role.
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
  if (isReviewer) return { isReady: true, isReadOnly: true, ...reviewerAccessOf(readableSubjects) };
  return {
    isReady: user !== null,
    isReadOnly: false,
    ...callerAccessOf(user?.role, user?.rolePermissions ?? []),
  };
}
