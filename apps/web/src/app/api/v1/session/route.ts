import { defineBffRoute } from '@/apis/server/bff/BffRoute.server';
import { answerSessionRead } from '@/features/session/state/WebSession.server';

export const { GET, POST, PUT, PATCH, DELETE } = defineBffRoute({
  methods: ['GET'],
  bucket: 'read',
  handle: answerSessionRead,
});
