// The e2e typecheck imports cms-admin files through @config/* and @features/*.
// These references bring in the ambient types those files rely on (ImportMeta.env
// and the axios request-config flags). A moved or renamed file fails the typecheck
// with TS6053, so the paths cannot rot silently.
/// <reference path="../../cms-admin/src/vite-env.d.ts" />
/// <reference path="../../cms-admin/src/features/auth/session/refresh/Auth.interceptor.ts" />
