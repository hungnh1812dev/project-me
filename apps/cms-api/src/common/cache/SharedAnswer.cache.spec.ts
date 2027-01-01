import { SharedAnswerCache } from './SharedAnswer.cache';

const TTL_MS = 1000;

describe('SharedAnswerCache', () => {
  it('shares one computation until the time is up', async () => {
    const cache = new SharedAnswerCache<number>(TTL_MS);
    let runs = 0;
    const compute = () => Promise.resolve((runs += 1));
    const together = await Promise.all([
      cache.answerOf('a', 0, compute),
      cache.answerOf('a', 0, compute),
      cache.answerOf('a', TTL_MS - 1, compute),
    ]);
    expect(together).toEqual([1, 1, 1]);
    await expect(cache.answerOf('a', TTL_MS, compute)).resolves.toBe(2);
    await expect(cache.answerOf('b', TTL_MS, compute)).resolves.toBe(3);
  });

  it('keeps no failure, and a late failure removes no newer answer', async () => {
    const cache = new SharedAnswerCache<number>(TTL_MS);
    let fail: (error: Error) => void = () => undefined;
    const late = cache.answerOf('a', 0, () => new Promise((_resolve, reject) => (fail = reject)));
    cache.clear();
    await expect(cache.answerOf('a', 0, () => Promise.resolve(1))).resolves.toBe(1);
    fail(new Error('late'));
    await expect(late).rejects.toThrow('late');
    await expect(cache.answerOf('a', 0, () => Promise.resolve(2))).resolves.toBe(1);

    await expect(cache.answerOf('b', 0, () => Promise.reject(new Error('no')))).rejects.toThrow(
      'no',
    );
    await expect(cache.answerOf('b', 0, () => Promise.resolve(3))).resolves.toBe(3);
  });
});
