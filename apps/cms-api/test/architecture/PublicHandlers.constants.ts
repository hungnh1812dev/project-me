/**
 * Controller handlers that carry no `@RequirePermission` on purpose. The
 * permission guard lets a handler without metadata through (SPEC D5), so
 * every such handler must be listed here with the reason it is safe. A new
 * unlisted handler fails `PermissionMetadata.architecture.spec.ts`.
 */
export type PublicHandlerReason =
  | 'public'
  | 'authenticated-only'
  | 'document-auth-guard'
  /** Exists only when `rateLimit.resetEnabled` is set (test stacks); no login by design. */
  | 'config-gated-test-only';

export interface PublicHandler {
  /** `ControllerClassName.methodName` */
  handler: string;
  reason: PublicHandlerReason;
}

const publicHandlers = (
  controller: string,
  reason: PublicHandlerReason,
  methods: readonly string[],
): PublicHandler[] => methods.map((method) => ({ handler: `${controller}.${method}`, reason }));

export const PUBLIC_HANDLERS: readonly PublicHandler[] = [
  ...publicHandlers('HealthController', 'public', ['live', 'ready']),
  ...publicHandlers('MediaFilesController', 'public', ['read']),
  ...publicHandlers('MediaPlaceholdersController', 'public', ['read']),
  ...publicHandlers('AuthController', 'public', ['login', 'refresh', 'logout']),
  ...publicHandlers('AuthController', 'authenticated-only', ['me']),
  ...publicHandlers('OwnerSetupController', 'public', ['status', 'createOwner']),
  ...publicHandlers('PasswordController', 'public', ['requestOtp', 'reset', 'set']),
  ...publicHandlers('PasswordController', 'authenticated-only', ['change']),
  ...publicHandlers('TwoFactorController', 'public', ['verify', 'emailChallenge']),
  ...publicHandlers('TwoFactorController', 'authenticated-only', [
    'setupTotp',
    'enable',
    'disable',
    'sendEmailCode',
  ]),
  ...publicHandlers('ReviewerController', 'public', ['status', 'createSession']),
  ...publicHandlers('ReviewerPassController', 'public', ['renewToken', 'leave']),
  ...publicHandlers('BackupsController', 'authenticated-only', ['createDownloadLink']),
  ...publicHandlers('AuditLogsController', 'authenticated-only', [
    'list',
    'signIns',
    'signInStatsOf',
    'purge',
  ]),
  ...publicHandlers('ContentTypesController', 'authenticated-only', [
    'list',
    'get',
    'validate',
    'schemaSaveStatus',
    'saveSchema',
    'deleteSchema',
    'listSchemaFiles',
    'readSchemaFile',
  ]),
  ...publicHandlers('GraphqlController', 'document-auth-guard', ['query']),
  ...publicHandlers('TestSupportController', 'config-gated-test-only', ['resetRateLimits']),
];
