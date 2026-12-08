import { describe, expect, it } from 'vitest';

import { precheckSync } from './precheck';
import { mapMvResponse } from './millionverifier';
import { mapLimit } from './verify';

describe('precheckSync', () => {
  it('passes a normal address', () => {
    const r = precheckSync('  Buyer@Example.com ');
    expect(r).toMatchObject({ email: 'buyer@example.com', pass: true, role: false });
  });

  it('rejects bad syntax', () => {
    for (const bad of ['no-at-sign', 'a@b', 'a..b@x.com', '@x.com', 'a@-x.com']) {
      expect(precheckSync(bad)).toMatchObject({ pass: false, status: 'invalid', reason: 'syntax' });
    }
  });

  it('suggests a fix for a typo domain', () => {
    expect(precheckSync('john@gmial.com')).toMatchObject({
      pass: false,
      reason: 'typo',
      suggestion: 'john@gmail.com',
    });
  });

  it('rejects disposable domains', () => {
    expect(precheckSync('x@mailinator.com')).toMatchObject({ pass: false, reason: 'disposable' });
  });

  it('flags role addresses but still passes them', () => {
    expect(precheckSync('sales@company.com')).toMatchObject({ pass: true, role: true });
  });
});

describe('mapMvResponse', () => {
  it('maps results to statuses', () => {
    expect(mapMvResponse({ result: 'ok' }).status).toBe('valid');
    expect(mapMvResponse({ result: 'catch_all' }).status).toBe('catch_all');
    expect(mapMvResponse({ result: 'invalid' }).status).toBe('invalid');
    expect(mapMvResponse({ result: 'disposable' }).status).toBe('invalid');
    expect(mapMvResponse({ result: 'error' }).status).toBe('risky');
    expect(mapMvResponse({ result: 'unknown' }).status).toBe('unknown');
  });

  it('falls back to resultcode', () => {
    expect(mapMvResponse({ resultcode: 1 }).status).toBe('valid');
    expect(mapMvResponse({ resultcode: 6 }).status).toBe('invalid');
  });

  it('keeps the did-you-mean suggestion and credits', () => {
    expect(mapMvResponse({ result: 'invalid', didyoumean: 'a@gmail.com', credits: 99 })).toMatchObject({
      suggestion: 'a@gmail.com',
      credits: 99,
    });
  });
});

describe('mapLimit', () => {
  it('runs every item with bounded concurrency', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('stops and rethrows on failure', async () => {
    await expect(
      mapLimit([1, 2, 3], 1, async (n) => {
        if (n === 2) throw new Error('boom');
        return n;
      }),
    ).rejects.toThrow('boom');
  });
});
