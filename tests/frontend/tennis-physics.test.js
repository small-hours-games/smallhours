// Tennis shot physics on the TV and swing reading on the phone, tested as plain functions:
// tv.js exposes SH_TENNIS_PHYSICS and phone.js SH_TENNIS_SENSOR when they load.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const tvJs = readFileSync(new URL('../../games/arcade-tennis/client/tv.js', import.meta.url), 'utf8');
const phoneJs = readFileSync(new URL('../../games/arcade-tennis/client/phone.js', import.meta.url), 'utf8');

function load(src) {
  const window = {};
  runInNewContext(src, {
    window, Math, Number, JSON, String, performance: { now: () => 0 },
    SH: { registerGame: vi.fn(), phoneLink: vi.fn(), getReady: () => ({}), motionAccess: vi.fn(), tvLink: vi.fn() }, document: { getElementById: () => null, querySelectorAll: () => [] },
  });
  return window;
}

const P = load(tvJs).SH_TENNIS_PHYSICS;
const S = load(phoneJs).SH_TENNIS_SENSOR;

/** Fly a shot from the near baseline until its first bounce; reports net clearance, peak and landing. */
function fly(shot, { y = 1.0, x = 0, isSweet = true, wingOk = true } = {}) {
  const start = { x, y, z: P.HALF_L - 0.4 };
  const v = P.shotVelocity({ shot: { aimX: 0, ...shot }, ballPos: start, isNear: true, isSweet, wingOk });
  const ball = { pos: { ...start }, vel: { x: v.vx, y: v.vy, z: v.vz }, spin: v.spin };
  let peak = ball.pos.y;
  let netY = null;
  for (let i = 0; i < 2000; i++) {
    const prevZ = ball.pos.z;
    P.stepBall(ball, 1 / 120);
    peak = Math.max(peak, ball.pos.y);
    if (prevZ > 0 && ball.pos.z <= 0) netY = ball.pos.y;
    if (ball.pos.y <= 0.18) break;
  }
  const landZ = ball.pos.z;
  const before = { ...ball.vel };
  P.bounceBall(ball);
  return { v, peak, netY, landZ, landX: ball.pos.x, bounceVy: ball.vel.y, inVy: -before.y };
}

const inCourt = r => r.landZ < 0 && r.landZ > -P.HALF_L && Math.abs(r.landX) <= P.HALF_W;

describe('Tennis TV shot physics', () => {
  it('every shot type from a normal contact clears the net and lands in the court', () => {
    for (const shotType of ['topspin', 'flat', 'slice', 'lob']) {
      for (const speed of [0.8, 1.2, 1.6]) {
        const r = fly({ shotType, speed });
        expect(r.netY, `${shotType} ${speed}x clears the net`).toBeGreaterThan(0.94 + 0.12);
        expect(inCourt(r), `${shotType} ${speed}x lands in (z=${r.landZ.toFixed(1)})`).toBe(true);
      }
    }
  });

  it('a lob climbs far higher than a flat drive', () => {
    expect(fly({ shotType: 'lob', speed: 1.1 }).peak).toBeGreaterThan(fly({ shotType: 'flat', speed: 1.1 }).peak + 2);
  });

  it('topspin dips in shorter than a flat shot at the same pace and kicks up higher', () => {
    const top = fly({ shotType: 'topspin', speed: 1.3, spin: 0.8 });
    const flat = fly({ shotType: 'flat', speed: 1.3 });
    const slice = fly({ shotType: 'slice', speed: 1.3, spin: -0.8 });
    expect(top.v.spin).toBeGreaterThan(0);
    expect(slice.v.spin).toBeLessThan(0);
    expect(top.bounceVy / top.inVy).toBeGreaterThan(flat.bounceVy / flat.inVy);
    expect(slice.bounceVy / slice.inVy).toBeLessThan(flat.bounceVy / flat.inVy);
  });

  it('the wrong wing costs pace and pulls the aim to the middle', () => {
    const good = P.shotVelocity({ shot: { shotType: 'flat', speed: 1.5, aimX: 1 }, ballPos: { x: 0, y: 1, z: 11 }, isNear: true, isSweet: true, wingOk: true });
    const bad = P.shotVelocity({ shot: { shotType: 'flat', speed: 1.5, aimX: 1 }, ballPos: { x: 0, y: 1, z: 11 }, isNear: true, isSweet: true, wingOk: false });
    expect(Math.abs(bad.vz)).toBeLessThan(Math.abs(good.vz) * 0.75);
    expect(Math.abs(bad.vx)).toBeLessThan(Math.abs(good.vx));
  });

  it('a smash needs a high ball; a low one becomes a flat drive', () => {
    expect(P.shotVelocity({ shot: { shotType: 'smash', speed: 1.6 }, ballPos: { x: 0, y: 2.2, z: 11 }, isNear: true, isSweet: true }).type).toBe('smash');
    expect(P.shotVelocity({ shot: { shotType: 'smash', speed: 1.6 }, ballPos: { x: 0, y: 1.0, z: 11 }, isNear: true, isSweet: true }).type).toBe('flat');
  });

  it('a clean serve clears the net and lands in the diagonal service box at any swing speed', () => {
    for (const speed of [0.7, 1.0, 1.4, 1.85]) {
      for (const h of [2.0, 2.5, 2.95]) {
        const start = { x: 1.5, y: h, z: P.HALF_L + 0.2 };
        const v = P.serveVelocity({ shot: { speed, aimX: 0 }, ballPos: start, isNear: true, serverX: 1.5, isSweet: true });
        const b = { pos: { ...start }, vel: { x: v.vx, y: v.vy, z: v.vz }, spin: v.spin };
        let netY = null;
        for (let i = 0; i < 4000 && b.pos.y > 0.18; i++) {
          const pz = b.pos.z;
          P.stepBall(b, 1 / 240);
          if (pz > 0 && b.pos.z <= 0) netY = b.pos.y;
        }
        expect(netY, `serve ${speed}x from ${h} m`).toBeGreaterThan(1.06);
        expect(b.pos.z).toBeLessThan(0);
        expect(b.pos.z).toBeGreaterThan(-6.4); // inside the service line
        expect(b.pos.x).toBeLessThan(0); // diagonal box
        expect(b.pos.x).toBeGreaterThan(-P.HALF_W);
      }
    }
  });

  it('the serve toss stays hittable for a human toss-then-swing (measured ~0.8 s)', () => {
    // Swing Lab: toss motion fired at 0.80 s, the serve swing at 1.58 s → 0.78 s plus network.
    for (let t = 0.3; t <= 1.05; t += 0.05) {
      const h = P.tossHeight(t);
      expect(h, `height ${t.toFixed(2)} s after the toss`).toBeGreaterThanOrEqual(P.SERVE_MIN_Y);
      expect(h).toBeLessThanOrEqual(P.SERVE_MAX_Y);
    }
    for (const t of [0.75, 0.8, 0.85]) {
      expect(P.tossHeight(t)).toBeGreaterThanOrEqual(P.SERVE_SWEET[0]);
      expect(P.tossHeight(t)).toBeLessThanOrEqual(P.SERVE_SWEET[1]);
    }
  });

  it('the AI misses fast, spun balls more often than easy ones', () => {
    const easy = P.botMissChance({ vel: { z: 15 }, spin: 0 });
    const hard = P.botMissChance({ vel: { z: 42 }, spin: 0.9 });
    expect(easy).toBeCloseTo(0.08, 2);
    expect(hard).toBeGreaterThan(0.4);
    expect(hard).toBeLessThan(0.5);
  });

  it('forehand is the right-hand side for both ends of the court', () => {
    expect(P.wingFor({ pos: { x: 0 }, isNear: true }, 1.2)).toBe('forehand');
    expect(P.wingFor({ pos: { x: 0 }, isNear: true }, -1.2)).toBe('backhand');
    expect(P.wingFor({ pos: { x: 0 }, isNear: false }, -1.2)).toBe('forehand');
    expect(P.wingFor({ pos: { x: 0 }, isNear: false }, 1.2)).toBe('backhand');
    // A left-hander's forehand is on the other side.
    expect(P.wingFor({ pos: { x: 0 }, isNear: true, left: true }, 1.2)).toBe('backhand');
    expect(P.wingFor({ pos: { x: 0 }, isNear: false, left: true }, 1.2)).toBe('forehand');
  });
});

describe('Tennis phone swing reading', () => {
  it('screen up is forehand and screen down is backhand, whatever the phone pitch', () => {
    // flat, screen up / held at 40 deg / screen down (beta past 90) / flipped over the long axis
    expect(S.sideFromFace(S.upVector(0, 0).z)).toBe('forehand');
    expect(S.sideFromFace(S.upVector(40, 20).z)).toBe('forehand');
    expect(S.sideFromFace(S.upVector(160, 0).z)).toBe('backhand');
    expect(S.sideFromFace(S.upVector(10, 170).z)).toBe('backhand');
    // on its edge the screen does not face the sky, so it counts as a backhand
    expect(S.sideFromFace(S.upVector(0, 88).z)).toBe('backhand');
  });

  it('reads lob, topspin, flat, slice and smash from the swing direction', () => {
    expect(S.classifySwing({ speed: 1.1, vertRatio: 1.4 }).shotType).toBe('lob');
    expect(S.classifySwing({ speed: 1.2, vertRatio: 0.5 }).shotType).toBe('topspin');
    expect(S.classifySwing({ speed: 1.2, vertRatio: 0.05 }).shotType).toBe('flat');
    expect(S.classifySwing({ speed: 1.1, vertRatio: -0.5 }).shotType).toBe('slice');
    expect(S.classifySwing({ speed: 1.6, vertRatio: -1.3 }).shotType).toBe('smash');
    // a hard upward swing is a topspin drive, not a lob
    expect(S.classifySwing({ speed: 1.7, vertRatio: 1.4 }).shotType).toBe('topspin');
    expect(S.classifySwing({ speed: 1.2, vertRatio: 0.5 }).spin).toBeGreaterThan(0);
    expect(S.classifySwing({ speed: 1.1, vertRatio: -0.5 }).spin).toBeLessThan(0);
  });
});

describe('Tennis physics on slow and fast TVs', () => {
  it('splits long frames so a 20 or 30 fps TV plays the same shot as a 60 fps one', () => {
    expect([1 / 144, 1 / 60, 0.0175, 1 / 30, 1 / 20].map(P.physicsSteps)).toEqual([1, 1, 1, 2, 3]);
    const land = fps => {
      const pos = { x: 0, y: 1, z: 11.4 };
      const v = P.shotVelocity({ shot: { aimX: 0, speed: 1.2, shotType: 'topspin', spin: 0.5 }, ballPos: pos, isNear: true, isSweet: true });
      const ball = { pos: { ...pos }, vel: { x: v.vx, y: v.vy, z: v.vz }, spin: v.spin };
      for (;;) {
        const n = P.physicsSteps(1 / fps);
        for (let i = 0; i < n; i++) {
          P.stepBall(ball, 1 / fps / n);
          if (ball.pos.y <= 0.18) return ball.pos.z;
        }
      }
    };
    expect(land(30)).toBeCloseTo(land(60), 5);
    expect(land(20)).toBeCloseTo(land(60), 5);
  });
});
