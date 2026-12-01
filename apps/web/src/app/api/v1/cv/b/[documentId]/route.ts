import { defineBffRoute } from '@/apis/server/bff/BffRoute.server';
import { answerCvBRead } from '@/views/cv-type-b/PageCvB.data';

export const { GET, POST, PUT, PATCH, DELETE } = defineBffRoute({
  methods: ['GET'],
  bucket: 'read',
  handle: answerCvBRead,
});
