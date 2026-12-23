import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ID_PARAM } from '../../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../../common/constants/Http.constants';
import { ClientIpResolver, clientMetaOf } from '../../../../common/http/ClientIp.resolver';
import { parseRequest } from '../../../../common/http/RequestParsing.rules';
import { documentIdSchema } from '../../../../common/validation/SharedSchemas.rules';
import { PermissionAction } from '../../domain/Access.constants';
import { requireAccountActor } from '../../domain/policy/Rank.rules';
import { ROLES_ROUTES } from '../../http/AccessHttp.constants';
import { JwtAuthGuard, type AuthenticatedRequest } from '../../http/JwtAuth.guard';
import { PermissionGuard, RequirePermission } from '../../http/Permission.guard';
import { ReviewerReadable } from '../../http/ReviewerRoute.guard';
import { RolesService, type ReviewerRoleView, type RoleView } from '../application/Roles.service';
import {
  createRoleSchema,
  replacePermissionsSchema,
  updateRoleSchema,
} from './AccessManagement.requests';

const SUBJECT = 'roles';

/**
 * SPEC §9 roles. The guard checks the `roles` permission; the
 * service enforces D6 (role rank below the actor's) and system-role rules.
 */
@Controller(ROLES_ROUTES.ROOT)
@UseGuards(JwtAuthGuard, PermissionGuard)
export class RolesController {
  constructor(
    private readonly roles: RolesService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  @Get()
  @ReviewerReadable()
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequirePermission({ action: PermissionAction.read, subject: SUBJECT })
  async list(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ data: RoleView[] } | { data: ReviewerRoleView[] }> {
    if (req.user.actor.kind === 'reviewer') return { data: await this.roles.listForReviewer() };
    return { data: await this.roles.list(requireAccountActor(req.user.actor)) };
  }

  @Post()
  @RequirePermission({ action: PermissionAction.create, subject: SUBJECT })
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown): Promise<RoleView> {
    return this.roles.create(
      requireAccountActor(req.user.actor),
      parseRequest(createRoleSchema, body),
      clientMetaOf(this.clientIp, req),
    );
  }

  @Patch(ROLES_ROUTES.BY_ID)
  @RequirePermission({ action: PermissionAction.update, subject: SUBJECT })
  update(
    @Req() req: AuthenticatedRequest,
    @Param(ID_PARAM) id: string,
    @Body() body: unknown,
  ): Promise<RoleView> {
    return this.roles.update(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      parseRequest(updateRoleSchema, body),
      clientMetaOf(this.clientIp, req),
    );
  }

  @Delete(ROLES_ROUTES.BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({ action: PermissionAction.delete, subject: SUBJECT })
  remove(@Req() req: AuthenticatedRequest, @Param(ID_PARAM) id: string): Promise<void> {
    return this.roles.remove(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      clientMetaOf(this.clientIp, req),
    );
  }

  /** Replaces the whole set: `{ permissions: [...] }` (permission row shape). */
  @Put(ROLES_ROUTES.PERMISSIONS)
  @RequirePermission({ action: PermissionAction.update, subject: SUBJECT })
  replacePermissions(
    @Req() req: AuthenticatedRequest,
    @Param(ID_PARAM) id: string,
    @Body() body: unknown,
  ): Promise<RoleView> {
    return this.roles.replacePermissions(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      parseRequest(replacePermissionsSchema, body).permissions,
      clientMetaOf(this.clientIp, req),
    );
  }
}
