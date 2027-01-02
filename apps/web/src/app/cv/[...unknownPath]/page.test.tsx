import { notFound } from 'next/navigation';

import UnknownCvPathPage from './page';

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

describe('UnknownCvPathPage', () => {
  it('answers every unknown path under /cv with notFound()', () => {
    expect(() => UnknownCvPathPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledOnce();
  });
});
