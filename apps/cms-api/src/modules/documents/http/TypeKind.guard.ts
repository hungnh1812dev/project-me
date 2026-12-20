import {
  applyDecorators,
  Injectable,
  NotFoundException,
  SetMetadata,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { PermissionGuard } from '../../access';
import { DocumentAuthGuard } from '../../access/document-auth';
import { ContentRegistry } from '../../content-engine';
import type { DOCUMENT_KINDS } from './DocumentsHttp.constants';

type DocumentKind = (typeof DOCUMENT_KINDS)[keyof typeof DOCUMENT_KINDS];

const TYPE_KIND_METADATA_KEY = 'abyss:documents:kind';

/**
 * CE-17: a route of one kind answers a type of the other kind with the `404` of an unknown
 * type. It runs after `PermissionGuard`, so a caller who cannot read the type gets that
 * guard's answer on every route and the kind never shows; it runs before any handler code
 * reads the body or the query.
 */
@Injectable()
export class TypeKindGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly registry: ContentRegistry,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const kind = this.reflector.get<DocumentKind | undefined>(
      TYPE_KIND_METADATA_KEY,
      context.getClass(),
    );
    const slug: unknown = context.switchToHttp().getRequest<Request>().params[SLUG_PARAM];
    if (kind === undefined || typeof slug !== 'string') throw new NotFoundException();
    const type = (await this.registry.registry()).resolve(slug);
    if (type.definition.kind !== kind) throw new NotFoundException();
    return true;
  }
}

/** Marks a controller as serving one kind of type: authentication, permission, then the kind check. */
export const DocumentsOfKind = (kind: DocumentKind) =>
  applyDecorators(
    SetMetadata(TYPE_KIND_METADATA_KEY, kind),
    UseGuards(DocumentAuthGuard, PermissionGuard, TypeKindGuard),
  );
