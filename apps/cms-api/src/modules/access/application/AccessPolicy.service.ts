import { Injectable } from '@nestjs/common';

import { ContentRegistry, type ContentTypeRegistry } from '../../content-engine';
import { PermissionAction, SYSTEM_SUBJECTS } from '../domain/Access.constants';
import { isOwnerRole, type ActorContext } from '../domain/ActorContext.entity';
import type { FieldList } from '../domain/field-access/FieldPaths.rules';
import { PolicyEvaluator } from '../domain/policy/PolicyEvaluator.rules';
import { SubjectCatalog } from '../domain/SubjectCatalog.rules';

export interface AccessPolicy {
  catalog: SubjectCatalog;
  evaluator: PolicyEvaluator;
}

/** One row of the caller's own role, as the admin's access hint needs it: no ids, conditions or readable fields. */
export interface OwnRolePermissionRow {
  subject: string;
  action: PermissionAction;
  writableFields: FieldList;
}

/**
 * The app's `SubjectCatalog` and `PolicyEvaluator`, built from the content
 * registry once it is loaded (lazily, see ContentRegistry).
 */
@Injectable()
export class AccessPolicyService {
  private built: { registry: ContentTypeRegistry; policy: AccessPolicy } | undefined;

  constructor(private readonly registry: ContentRegistry) {}

  async policy(): Promise<AccessPolicy> {
    const registry = await this.registry.registry();
    if (this.built?.registry !== registry) {
      const catalog = new SubjectCatalog(registry);
      this.built = {
        registry,
        policy: { catalog, evaluator: new PolicyEvaluator(catalog) },
      };
    }
    return this.built.policy;
  }

  /** Names of the subjects the actor may read (content types and system subjects); names only, never fields. */
  async readableSubjectsOf(actor: ActorContext): Promise<string[]> {
    const { catalog, evaluator } = await this.policy();
    return [...catalog.contentTypeSlugs(), ...SYSTEM_SUBJECTS]
      .filter((subject) => evaluator.can(actor, PermissionAction.read, subject))
      .sort();
  }

  /**
   * The rows of the account's own role, read from the role the permission guard
   * loaded for this request (AA-2). The owner holds everything by rank, so it gets none.
   */
  ownRolePermissionsOf(actor: Extract<ActorContext, { kind: 'account' }>): OwnRolePermissionRow[] {
    if (isOwnerRole(actor.role)) return [];
    return actor.role.permissions.map(({ subject, action, writableFields }) => ({
      subject,
      action,
      writableFields,
    }));
  }
}
