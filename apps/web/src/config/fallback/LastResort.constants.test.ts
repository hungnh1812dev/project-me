import * as builtInText from './LastResort.constants';

describe('built-in visitor text', () => {
  it('names the BFF in no built-in text (WEB-13)', () => {
    const texts = Object.values(builtInText).flatMap((group) => Object.values<string>(group));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => /bff/i.test(text))).toEqual([]);
  });
});
