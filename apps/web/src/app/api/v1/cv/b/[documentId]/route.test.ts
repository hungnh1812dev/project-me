import { describe, expect, it, vi } from 'vitest';

import { answerCvBRead } from '@/views/cv-type-b/PageCvB.data';

const defineBffRoute = vi.hoisted(() =>
  vi.fn<() => Record<string, unknown>>(() => ({ GET: vi.fn<() => void>() })),
);

vi.mock('../../../../../../apis/server/bff/BffRoute.server', () => ({ defineBffRoute }));

describe('/api/v1/cv/b/[documentId] route', () => {
  it('exports GET wired to answerCvBRead with its route options', async () => {
    const route = await import('./route');

    expect(route.GET).toBeTypeOf('function');
    expect(defineBffRoute).toHaveBeenCalledWith({
      methods: ['GET'],
      bucket: 'read',
      handle: answerCvBRead,
    });
  });
});
