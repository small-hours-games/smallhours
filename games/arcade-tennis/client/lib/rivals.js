// Small Hours Tennis: the computer's players. They are the platform's own AI characters
// (src/engine/bots/personas.js, drawn by SH.aiRobotRig), each with a way of playing. Here is what they
// want and what they get wrong; 3-match.js moves them and plays the ball.
//
//   const r = SH_TENNIS_RIVALS.pick('Turbo');          // or 'bot_4'; anybody unknown plays like Nova-7
//   createMatch({ bots: [false, true], level: 'normal', rivals: [null, r] });     // or names
//   r.name, r.avatarOf (name for SH.aiRobotRig and SH_AI), r.avatar, r.style, r.about (short, for the TV)
//   SH_TENNIS_RIVALS.line(r, 'hello' | 'point' | 'lost' | 'rally' | 'win' | 'loss')  // something to say, or ''
(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mixOf = (pair, k) => pair[0] + (pair[1] - pair[0]) * k;

  // pace: m/s along the ground, slowest and fastest. top, slice, drop: how often; spin: how much.
  // wide: how far out it aims, 0..1. away: how much it plays to where you are not. net: how often it comes
  // forward behind a good ball. attack: how often a high ball is smashed. slip: mistakes of its own; tire:
  // more of them with every stroke of a rally; rush: how much a fast ball upsets it. feet: m/s. read:
  // seconds before it moves. calm: seconds before it serves. serve: m/s; fault: how often the first one is
  // out. deep: metres behind its baseline where it waits.
  const LIST = [
    {
      id: 'nova', name: 'Nova-7', avatar: '\u{1F916}', style: 'all-rounder', about: trKey('Does a bit of everything'),
      pace: [16, 22], top: 0.4, slice: 0.15, drop: 0.03, spin: 0.55, wide: 0.65, away: 0.5, net: 0.15, attack: 0.85, slip: 0.047, tire: 0.019, rush: 1, feet: 4.2, read: 0.29, calm: 1.2, serve: [23, 29], fault: 0.2, deep: 0.5,
      lines: { hello: ['Racket calibrated.', 'Let us begin.'], point: [trKey('As calculated.'), trKey('Expected.')], lost: [trKey('Recalculating\u2026'), trKey('Good angle.')], rally: [trKey('Impressive data!')], win: ['Match complete.'], loss: ['You exceed my model.'] },
    },
    {
      id: 'glitch', name: 'Glitch', avatar: '\u{1F47E}', style: 'spinner', about: trKey('Spin, slices and drop shots'),
      pace: [14.5, 20], top: 0.5, slice: 0.32, drop: 0.09, spin: 1, wide: 0.8, away: 0.35, net: 0.1, attack: 0.7, slip: 0.044, tire: 0.017, rush: 0.9, feet: 4.4, read: 0.29, calm: 1, serve: [20, 26], fault: 0.18, deep: 0.5,
      lines: { hello: ['Sp-sp-spin time!', 'Which way is up?'], point: [trKey('Wheee!'), trKey('It c-c-curved!')], lost: [trKey('Oopsie.'), trKey('Error 404: ball.')], rally: [trKey('Don\u2019t st-stop!')], win: ['Not a bug!'], loss: ['Reboot? Again?'] },
    },
    {
      id: 'byte', name: 'Prof. Byte', avatar: '\u{1F9E0}', style: 'clay grinder', about: trKey('Gets everything back'),
      pace: [14, 18.5], top: 0.7, slice: 0.15, drop: 0.02, spin: 0.75, wide: 0.55, away: 0.3, net: 0.02, attack: 0.5, slip: 0.025, tire: 0.017, rush: 0.75, feet: 4.9, read: 0.25, calm: 1.6, serve: [19, 23], fault: 0.08, deep: 1.3,
      lines: { hello: ['Patience wins, my friend.', 'Shall we?'], point: [trKey('Patience.'), trKey('Quite so.')], lost: [trKey('Most irregular.'), trKey('Well struck!')], rally: [trKey('Splendid rally!')], win: ['Class dismissed.'], loss: ['Top marks to you.'] },
    },
    {
      id: 'turbo', name: 'Turbo', avatar: '\u{1F680}', style: 'big server', about: trKey('Huge serve, misses more'),
      pace: [18, 25], top: 0.25, slice: 0.03, drop: 0, spin: 0.45, wide: 0.7, away: 0.5, net: 0.12, attack: 1, slip: 0.069, tire: 0.022, rush: 0.8, feet: 4.1, read: 0.28, calm: 0.9, serve: [30, 40], fault: 0.34, deep: 0.3,
      lines: { hello: ['Full speed!', 'Ready? GO!'], point: [trKey('Zoom!'), trKey('Too fast!')], lost: [trKey('Too much gas!'), trKey('Speed bump!')], rally: [trKey('Faster! Faster!')], win: ['Chequered flag!'], loss: ['Out of fuel!'] },
    },
    {
      id: 'echo', name: 'Echo', avatar: '\u{1F6F0}\u{FE0F}', style: 'net rusher', about: trKey('Runs to the net. Lob it!'),
      pace: [16, 21], top: 0.25, slice: 0.35, drop: 0.03, spin: 0.55, wide: 0.6, away: 0.5, net: 0.65, attack: 1, slip: 0.039, tire: 0.019, rush: 0.9, feet: 4.4, read: 0.27, calm: 1.1, serve: [22, 28], fault: 0.2, deep: 0.2,
      lines: { hello: ['Coming closer\u2026 closer\u2026', 'Your serve\u2026 serve\u2026'], point: [trKey('Point\u2026 point\u2026')], lost: [trKey('Over me\u2026 over me\u2026')], rally: [trKey('Again\u2026 again\u2026')], win: ['Won\u2026 won\u2026'], loss: ['Well played\u2026 played\u2026'] },
    },
  ].map(r => Object.freeze({ ...r, avatarOf: r.name }));

  // slip, pace, feet, away, wide: times the rival's own. read: seconds more. lead: how much it eases off when
  // ahead and pulls itself together when behind. help: how much bad timing of the person is forgiven.
  const LEVELS = {
    easy: { slip: 0.68, pace: 1.03, feet: 0.92, away: 0.7, wide: 0.92, read: 0.03, lead: 0.1, help: 0.7 },
    normal: { slip: 0.53, pace: 1.15, feet: 0.97, away: 1.25, wide: 1.05, read: 0, lead: 0.06, help: 0.5 },
    hard: { slip: 0.33, pace: 1.25, feet: 1.08, away: 1.5, wide: 1.2, read: -0.04, lead: 0.04, help: 0.35 },
  };
  const levelOf = name => (Object.hasOwn(LEVELS, name || '') ? LEVELS[name] : LEVELS.normal);

  /** who: a name, an AI seat (bot_1 is the first, as on the platform) or a character from here. */
  function pick(who) {
    if (who && who.pace) return who;
    const seat = /^bot_(\d+)$/.exec(String(who || ''));
    return (seat ? LIST[(Number(seat[1]) - 1) % LIST.length] : LIST.find(r => r.name === who || r.id === who)) || LIST[0];
  }

  function line(rival, when, random = Math.random) {
    const said = rival.lines[when] || [];
    return said.length ? said[Math.floor(random() * said.length)] : '';
  }

  /**
   * What the rival makes of the ball on its way. meet: { y, z, at, volley }. seen: { serve, smash, pace, spin, late
   * (seconds it will get there after the ball), rally, lead, now, facing, gift (the person hit it with the wrong side) }.
   * Returns { at, how: 'good' | 'late' | 'net' | 'long' | 'wide', cause, shot, go, come }: a mistake always
   * has a cause that can be seen from the sofa. go: when it starts to move. come: it follows its ball to the net.
   */
  function decide(r, level, meet, seen, random) {
    const roll = random(), weak = clamp((11.8 - meet.z) / 3.5, 0, 1) * 0.7 + clamp((19 - seen.pace) / 8, 0, 1) * 0.5, shot = { kind: 'flat', spin: 0.08, force: Math.max(random(), random() * weak), volley: !!meet.volley, bold: Math.min(1, weak), gift: !!seen.gift && !meet.volley }, rushed = seen.late > -0.02;
    if (meet.y > 1.9 && random() < r.attack) Object.assign(shot, { kind: 'smash', spin: 0.15 });
    else if (meet.volley) Object.assign(shot, { spin: -0.1 });
    // Somebody at the net gets one over the head, or one past them. In trouble a high ball wins time.
    else if ((seen.facing.near && random() < 0.4) || (rushed && random() < 0.4)) Object.assign(shot, { kind: 'lob', spin: 0.1 });
    else if (roll < r.top) Object.assign(shot, { kind: 'topspin', spin: 0.3 + (r.spin - 0.3) * random() });
    else if (roll < r.top + r.slice) Object.assign(shot, { kind: 'slice', spin: -0.3 - (r.spin - 0.3) * random() });
    else if (roll < r.top + r.slice + r.drop && meet.z < 13 && !rushed) Object.assign(shot, { kind: 'drop', spin: -0.5 });
    if (shot.gift) { shot.force = Math.max(shot.force, 0.85); shot.bold = 1; }
    const why = {
      own: r.slip * (shot.kind === 'smash' ? 0.6 : 0.6 + shot.force * 0.8),
      pace: (Math.max(0, seen.pace - 18) * 0.007 + (seen.smash ? 0.75 : 0)) * r.rush,
      reach: clamp(seen.late + 0.06, 0, 0.5) * 0.8,
      spin: Math.max(0, Math.abs(seen.spin) - 0.2) * 0.07,
      tired: r.tire * Math.max(0, seen.rally - 2),
    };
    const sum = Object.values(why).reduce((a, b) => a + b, 0), risk = clamp(sum * level.slip * (1 + clamp(seen.lead, -4, 6) * level.lead) * (shot.gift ? 0.4 : 1), 0.012, 0.7);
    const come = !meet.volley && shot.kind !== 'lob' && !rushed && random() < r.net * (meet.z < 11.5 ? 1.6 : 1);
    const plan = { at: meet.at + (random() - 0.5) * 0.04, how: 'good', cause: null, shot, come, go: seen.now + Math.max(0.12, r.read + level.read + (seen.serve || seen.smash ? 0.12 : 0) + (random() - 0.5) * 0.08) };
    if (random() >= risk) return plan;
    let left = random() * sum;
    plan.cause = Object.keys(why).find(k => (left -= why[k]) < 0) || 'own';
    const any = (...list) => list[Math.floor(random() * list.length)];
    if (plan.cause === 'pace') plan.how = any('late', 'net', 'net', 'long');
    else if (plan.cause === 'reach') plan.how = any('net', 'net', 'late', 'wide');
    else if (plan.cause === 'spin') plan.how = seen.spin > 0 ? 'long' : 'net';       // topspin jumps off the racket, slice stays low
    else if (plan.cause === 'tired') plan.how = any('net', 'net', 'long');
    else plan.how = shot.kind === 'slice' || shot.kind === 'drop' ? any('net', 'net', 'wide') : any('net', 'net', 'long', 'wide');
    return plan;
  }

  const GIFT = 1.1;                  // an easy ball is put away: this much faster
  // Most balls come to the forehand side: that is the stroke that feels best.
  const FOREHAND = 0.67;
  /**
   * Where across the person will have to meet it. person: { open: their forehand side (1 or -1), x: where
   * they are now, near: they stand at the net }, all from the rival's side of the court.
   */
  function place(r, level, person, bold, random) {
    const out = person.x * person.open, away = (r.away + 0.6 * bold) * level.away;
    const forehand = random() < clamp(FOREHAND - out * 0.08 * away, 0.4, 0.88), far = 4.4 * Math.min(1, 0.6 + 0.4 * r.wide * level.wide);
    // Over there, from the body out to what this rival dares.
    const from = out + (forehand ? 0.1 : -0.9), to = forehand ? far : -far, reach = (to - from) * (forehand ? 1 : -1);
    if (reach < 0.3) return person.open * clamp(from, -far, far);
    return person.open * (from + (to - from) * Math.pow(random(), 1.05 - 0.4 * Math.min(1.6, away)) * (0.7 + 0.3 * r.wide * level.wide));
  }

  /** Where and how hard: { x, z, pace, spin, clear }. from: { x, z } where the ball is struck. stretch 0..1. */
  function aim(r, level, shot, stretch, from, person, random) {
    // It lands on the way to where it is met, about four fifths there.
    const x = clamp(from.x + (place(r, level, person, shot.bold || 0, random) - from.x) * 0.8, -3.7, 3.7);
    if (shot.kind === 'lob') return { x: x * 0.8, z: -(9.2 + random() * 1.2), pace: 10.5, spin: 0.1, clear: 1 };
    if (stretch > 0.45) return { x: x * 0.7, z: -(7 + random() * 2.5), pace: 14 * level.pace, spin: -0.15, clear: 0.7 };
    if (shot.kind === 'drop') return { x: from.x * 0.5 + x * 0.4, z: -(3.2 + random()), pace: 9.5, spin: shot.spin, clear: 0.3 };
    if (shot.kind === 'smash') return { x, z: -(7.4 + random() * 1.5), pace: 25 * level.pace, spin: 0.15, clear: 0.15 };
    if (shot.volley) return { x, z: -(6.5 + random() * 3), pace: (15 + 3 * shot.force) * level.pace, spin: shot.spin, clear: 0.2 };
    return { x, z: -(7.8 + random() * 2.6), pace: mixOf(r.pace, shot.force) * level.pace * (1 + 0.16 * (shot.bold || 0)) * (shot.kind === 'slice' ? 0.84 : 1) * (shot.gift ? GIFT : 1), spin: shot.spin, clear: shot.kind === 'flat' ? 0.25 : 0.45 };
  }

  /** outside: 1 when the outside of the box is on the person's forehand, else -1. Returns { x (0 the middle .. 1 the outside of the box), z, pace, spin, how: 'good' | 'net' | 'long' }. */
  function serve(r, level, second, random, outside) {
    const force = random(), out = random() < r.fault * (second ? 0.16 : 1) * (0.6 + 0.4 * level.slip);
    // Most of them to the forehand here too, some down the other line.
    const fore = random() < FOREHAND, near = 0.43 * random(), x = (outside > 0) === fore ? 0.52 + near : 0.06 + near;
    return { x, z: -(4.6 + random() * 1.2), pace: mixOf(r.serve, force) * level.pace * (second ? 0.8 : 1), spin: second ? 0.5 : 0.15, how: out ? (random() < 0.5 ? 'net' : 'long') : 'good' };
  }

  window.SH_TENNIS_RIVALS = { LIST, LEVELS, pick, levelOf, line, decide, aim, serve };
})();
