import { defineBffRoute } from '@/apis/server/bff/BffRoute.server';
import { loginBodySchema, logInVisitor } from '@/features/session/sign-in/SignIn.server';

export const { GET, POST, PUT, PATCH, DELETE } = defineBffRoute({
  methods: ['POST'],
  bucket: 'auth',
  bodySchema: loginBodySchema,
  handle: logInVisitor,
});
