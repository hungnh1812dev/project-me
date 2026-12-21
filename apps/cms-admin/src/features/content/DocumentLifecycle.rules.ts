import { PUBLISH_STATE, type PublishState } from './Content.constants';

export type LifecycleAction = 'edit' | 'publish' | 'unpublish' | 'discard' | 'delete';

/** What the caller holds on one content type (a right on the type or on every type). */
export interface LifecycleRights {
  update: boolean;
  publish: boolean;
  unpublish: boolean;
  delete: boolean;
}

export interface LifecycleActionState {
  isShown: boolean;
  isEnabled: boolean;
}

export interface LifecycleInput {
  rights: LifecycleRights;
  /** Missing for a document not saved yet or a type without draft and publish. */
  publishState: PublishState | undefined;
  draftAndPublish: boolean;
  /** The caller may write every root field of the type (needed to discard changes). */
  writesEveryField: boolean;
}

const HIDDEN: LifecycleActionState = { isShown: false, isEnabled: false };
const SHOWN_ENABLED: LifecycleActionState = { isShown: true, isEnabled: true };

function shownWhen(isShown: boolean, isEnabled: boolean): LifecycleActionState {
  return isShown ? { isShown, isEnabled } : HIDDEN;
}

/**
 * The one rule for which lifecycle actions a document shows and enables (CE-18, CE-22):
 * read by the edit page header and by the collection list's row menu. The API still
 * decides; this only hides or disables.
 */
export function lifecycleActionsOf({
  rights,
  publishState,
  draftAndPublish,
  writesEveryField,
}: LifecycleInput): Record<LifecycleAction, LifecycleActionState> {
  const hasLifecycle = draftAndPublish && publishState !== undefined;
  const isDraftOrModified =
    publishState === PUBLISH_STATE.DRAFT || publishState === PUBLISH_STATE.MODIFIED;
  const isLive =
    publishState === PUBLISH_STATE.MODIFIED || publishState === PUBLISH_STATE.PUBLISHED;
  return {
    edit: rights.update ? SHOWN_ENABLED : HIDDEN,
    publish: shownWhen(hasLifecycle && rights.publish, isDraftOrModified),
    unpublish: shownWhen(hasLifecycle && rights.unpublish, isLive),
    discard: shownWhen(
      hasLifecycle && rights.update && writesEveryField,
      publishState === PUBLISH_STATE.MODIFIED,
    ),
    delete: rights.delete ? SHOWN_ENABLED : HIDDEN,
  };
}
