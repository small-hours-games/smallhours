import { describe, it, expect } from 'vitest';
import { rateLimit, cooldown } from '../../src/transport/rate-limit.js';

function call(limiter, ip) {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let passed = false;
  limiter({ ip }, res, () => { passed = true; });
  return { passed, res };
}

describe('rateLimit', () => {
  it('lets through up to max requests per window, then answers 429', () => {
    let t = 1000;
    const limiter = rateLimit({ windowMs: 60000, max: 3, now: () => t });
    for (let i = 0; i < 3; i++) expect(call(limiter, '1.2.3.4').passed).toBe(true);
    const blocked = call(limiter, '1.2.3.4');
    expect(blocked.passed).toBe(false);
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.headers['Retry-After']).toBe('60');
    expect(blocked.res.body.error).toBeTruthy();
  });

  it('counts each address on its own', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1, now: () => 0 });
    expect(call(limiter, '1.1.1.1').passed).toBe(true);
    expect(call(limiter, '1.1.1.1').passed).toBe(false);
    expect(call(limiter, '2.2.2.2').passed).toBe(true);
  });

  it('opens again when the window has passed', () => {
    let t = 0;
    const limiter = rateLimit({ windowMs: 1000, max: 1, now: () => t });
    expect(call(limiter, '1.1.1.1').passed).toBe(true);
    expect(call(limiter, '1.1.1.1').passed).toBe(false);
    t = 1000;
    expect(call(limiter, '1.1.1.1').passed).toBe(true);
  });

  it('keeps a recently blocked address blocked when many others fill the list', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1, now: () => 0 });
    for (let i = 0; i < 3000; i++) call(limiter, `before-${i}`);
    expect(call(limiter, 'blocked').passed).toBe(true);
    expect(call(limiter, 'blocked').res.statusCode).toBe(429);
    for (let i = 0; i < 4000; i++) call(limiter, `after-${i}`);
    expect(call(limiter, 'blocked').res.statusCode).toBe(429);
  });

  it('holds at most 5000 addresses and lets the oldest go first', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1, now: () => 0 });
    for (let i = 0; i <= 5000; i++) call(limiter, `ip-${i}`);
    // Ask for the kept ones first: a forgotten address is added again and pushes out the next.
    expect(call(limiter, 'ip-1').passed).toBe(false);
    expect(call(limiter, 'ip-5000').passed).toBe(false);
    expect(call(limiter, 'ip-0').passed).toBe(true);
    expect(call(limiter, 'ip-2').passed).toBe(false);
    expect(call(limiter, 'ip-1').passed).toBe(true);
  });
});

describe('cooldown', () => {
  it('makes one address wait, and only that one', () => {
    let t = 0;
    const pause = cooldown({ intervalMs: 1000, now: () => t });
    expect(pause.waiting('1.1.1.1')).toBe(false);
    pause.start('1.1.1.1');
    expect(pause.waiting('1.1.1.1')).toBe(true);
    expect(pause.waiting('2.2.2.2')).toBe(false);
    t = 1000;
    expect(pause.waiting('1.1.1.1')).toBe(false);
  });

  it('keeps the running pauses when the list is full, and lets the oldest go', () => {
    let t = 0;
    const pause = cooldown({ intervalMs: 1000, maxEntries: 3, now: () => t });
    for (const ip of ['a', 'b', 'c', 'd']) { pause.start(ip); t += 1; }
    expect(['a', 'b', 'c', 'd'].map(ip => pause.waiting(ip))).toEqual([false, true, true, true]);
  });
});
