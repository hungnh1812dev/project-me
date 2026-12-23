import {
  customRole,
  grant,
  ownerOnlyTestCatalog,
  systemRole,
} from '../../../../../test/fixtures/Access.fixture';
import { PermissionAction } from '../../../../generated/prisma/client';
import { PERMISSION_ACTIONS } from '../Access.constants';
import { accountActor, anonymousActor, apiTokenActor, reviewerActor } from '../ActorContext.entity';
import {
  isCoveredByWildcard,
  OWNER_ONLY_CONTENT_TYPES,
  type SystemRoleSlug,
} from '../SystemRoles.entity';
import { PolicyEvaluator } from './PolicyEvaluator.rules';

const evaluator = new PolicyEvaluator(ownerOnlyTestCatalog());
const OWNER_ONLY = 'page-cv-b';
const ROLES_WITH_DEFAULTS: SystemRoleSlug[] = ['guest', 'editor', 'admin'];

describe('owner-only content types (PS-10, Q-CVS5)', () => {
  it('lists page-cv-a, page-cv-b and cv-profile', () => {
    expect([...OWNER_ONLY_CONTENT_TYPES].sort()).toEqual(['cv-profile', 'page-cv-a', 'page-cv-b']);
  });

  it.each(OWNER_ONLY_CONTENT_TYPES)('%s: no default role or wildcard token reads it', (type) => {
    expect(isCoveredByWildcard(type)).toBe(false);
    for (const slug of ROLES_WITH_DEFAULTS) {
      const actor = accountActor(1, systemRole(slug));
      for (const action of PERMISSION_ACTIONS) {
        expect(evaluator.can(actor, action, type)).toBe(false);
      }
      expect(evaluator.effectivePermissions(actor).some((p) => p.startsWith(`${type}:`))).toBe(
        false,
      );
    }
    const token = apiTokenActor(3, 1, systemRole('guest'), {
      permissions: [{ subject: '*', action: PermissionAction.read }],
    });
    expect(evaluator.can(token, PermissionAction.read, type)).toBe(false);
    expect(evaluator.can(accountActor(1, systemRole('owner')), PermissionAction.read, type)).toBe(
      true,
    );
  });

  it('isCoveredByWildcard is false only for the listed types', () => {
    expect(isCoveredByWildcard(OWNER_ONLY)).toBe(false);
    expect(isCoveredByWildcard('article')).toBe(true);
    expect(isCoveredByWildcard('*')).toBe(true);
  });

  it.each(ROLES_WITH_DEFAULTS)(
    '%s: no action on the owner-only type, defaults kept elsewhere',
    (slug) => {
      const actor = accountActor(1, systemRole(slug));
      for (const action of PERMISSION_ACTIONS) {
        expect(evaluator.can(actor, action, OWNER_ONLY)).toBe(false);
      }
      expect(evaluator.can(actor, PermissionAction.read, 'article')).toBe(true);
      expect(
        evaluator.effectivePermissions(actor).some((p) => p.startsWith(`${OWNER_ONLY}:`)),
      ).toBe(false);
    },
  );

  it('anonymous and reviewer sessions get nothing on it', () => {
    expect(
      evaluator.can(anonymousActor(systemRole('public')), PermissionAction.read, OWNER_ONLY),
    ).toBe(false);
    expect(
      evaluator.can(
        reviewerActor(7, 3, systemRole('reviewer', [grant('*', PermissionAction.read)])),
        PermissionAction.read,
        OWNER_ONLY,
      ),
    ).toBe(false);
  });

  it('the owner keeps full access', () => {
    const actor = accountActor(1, systemRole('owner'));
    expect(evaluator.can(actor, PermissionAction.publish, OWNER_ONLY)).toBe(true);
    expect(evaluator.effectivePermissions(actor)).toContain(`${OWNER_ONLY}:read`);
  });

  it('a row naming the slug still grants it', () => {
    const role = customRole(20, [
      grant('*', PermissionAction.read),
      grant(OWNER_ONLY, PermissionAction.update),
    ]);
    const actor = accountActor(1, role);
    expect(evaluator.can(actor, PermissionAction.update, OWNER_ONLY)).toBe(true);
    expect(evaluator.can(actor, PermissionAction.read, OWNER_ONLY)).toBe(false);
  });

  it('a token with scope * minted by guest reads nothing on it', () => {
    const actor = apiTokenActor(3, 1, systemRole('guest'), {
      permissions: [{ subject: '*', action: PermissionAction.read }],
    });
    expect(evaluator.can(actor, PermissionAction.read, 'article')).toBe(true);
    expect(evaluator.can(actor, PermissionAction.read, OWNER_ONLY)).toBe(false);
  });

  it('a token scoped to the slug gets nothing from the creator wildcard rows', () => {
    const actor = apiTokenActor(3, 1, systemRole('admin'), {
      permissions: [{ subject: OWNER_ONLY, action: PermissionAction.read }],
    });
    expect(evaluator.can(actor, PermissionAction.read, OWNER_ONLY)).toBe(false);
  });
});
