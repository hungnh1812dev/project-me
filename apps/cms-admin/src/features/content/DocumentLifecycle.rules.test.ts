import { describe, expect, it } from 'vitest';

import { PUBLISH_STATE, type PublishState } from './Content.constants';
import {
  lifecycleActionsOf,
  type LifecycleAction,
  type LifecycleInput,
  type LifecycleRights,
} from './DocumentLifecycle.rules';

const ALL_RIGHTS: LifecycleRights = { update: true, publish: true, unpublish: true, delete: true };
const NO_RIGHTS: LifecycleRights = {
  update: false,
  publish: false,
  unpublish: false,
  delete: false,
};

function actionsOf(overrides: Partial<LifecycleInput> = {}) {
  return lifecycleActionsOf({
    rights: ALL_RIGHTS,
    publishState: PUBLISH_STATE.DRAFT,
    draftAndPublish: true,
    writesEveryField: true,
    ...overrides,
  });
}

function shownOf(overrides: Partial<LifecycleInput> = {}): LifecycleAction[] {
  const actions = actionsOf(overrides);
  return (Object.keys(actions) as LifecycleAction[]).filter((name) => actions[name].isShown);
}

describe('lifecycleActionsOf', () => {
  it.each<[PublishState, boolean, boolean, boolean]>([
    [PUBLISH_STATE.DRAFT, true, false, false],
    [PUBLISH_STATE.MODIFIED, true, true, true],
    [PUBLISH_STATE.PUBLISHED, false, true, false],
  ])(
    'enables by state %s: publish %s, unpublish %s, discard %s',
    (publishState, publish, unpublish, discard) => {
      const actions = actionsOf({ publishState });
      expect(actions.publish).toEqual({ isShown: true, isEnabled: publish });
      expect(actions.unpublish).toEqual({ isShown: true, isEnabled: unpublish });
      expect(actions.discard).toEqual({ isShown: true, isEnabled: discard });
      expect(actions.edit).toEqual({ isShown: true, isEnabled: true });
      expect(actions.delete).toEqual({ isShown: true, isEnabled: true });
    },
  );

  it('shows nothing without any right', () => {
    expect(shownOf({ rights: NO_RIGHTS })).toEqual([]);
  });

  it.each<[keyof LifecycleRights, LifecycleAction[]]>([
    ['update', ['edit', 'discard']],
    ['publish', ['publish']],
    ['unpublish', ['unpublish']],
    ['delete', ['delete']],
  ])('the %s right alone shows %j', (right, expected) => {
    expect(shownOf({ rights: { ...NO_RIGHTS, [right]: true } })).toEqual(expected);
  });

  it('hides discard when the caller cannot write every root field', () => {
    expect(shownOf({ writesEveryField: false })).toEqual([
      'edit',
      'publish',
      'unpublish',
      'delete',
    ]);
  });

  it.each([
    ['a type without draft and publish', { draftAndPublish: false }],
    ['a document with no publish state', { publishState: undefined }],
  ])('hides publish, unpublish and discard for %s', (_name, overrides) => {
    expect(shownOf(overrides)).toEqual(['edit', 'delete']);
  });
});
