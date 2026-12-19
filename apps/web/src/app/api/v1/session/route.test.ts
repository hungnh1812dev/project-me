import { describe, expect, it, vi } from 'vitest';

import { answerSessionRead, publicUserOf } from '@/features/session/state/WebSession.server';

const defineBffRoute = vi.hoisted(() =>
  vi.fn<() => Record<string, unknown>>(() => ({ GET: vi.fn<() => void>() })),
);

vi.mock('../../../../apis/server/bff/BffRoute.server', () => ({ defineBffRoute }));

describe('/api/v1/session route', () => {
  it('exports GET wired to answerSessionRead with its route options', async () => {
    const route = await import('./route');

    expect(route.GET).toBeTypeOf('function');
    expect(defineBffRoute).toHaveBeenCalledWith({
      methods: ['GET'],
      bucket: 'read',
      handle: answerSessionRead,
    });
  });

  it('answers the avatar and no other new key of the account', () => {
    const account = {
      id: '1',
      email: 'a@b.c',
      displayName: 'A',
      role: 'reader',
      avatar: { url: '/m/a.webp', thumbnailUrl: '/m/a-t.webp' },
      permissions: ['cv:read'],
      accessToken: 'secret',
    };
    expect(Object.keys(publicUserOf(account)).sort()).toEqual([
      'avatar',
      'displayName',
      'email',
      'id',
      'role',
    ]);
  });
});
