// @vitest-environment node
import { describe, expect, it } from 'vitest';

describe('server import (AS-3)', () => {
  it('has no window or document in this environment', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('imports the engine entry without touching window or document', async () => {
    const entry = await import('../src/index');
    expect(entry.DEFAULT_OPTIONS.loop).toBe(true);
    expect(entry.DEFAULT_LABELS.slider).toBe('carousel');
  });

  it('imports the React entry without touching window or document', async () => {
    await expect(import('../src/React.entry')).resolves.toBeDefined();
  });
});
