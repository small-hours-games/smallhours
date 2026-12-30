// Small Hours Ping Pong: the computer's players. They are the platform's own AI characters
// (src/engine/bots/personas.js, drawn by SH.aiRobotRig), each with a way of playing. Here is what they
// want and what they get wrong; 5-match.js moves them and plays the ball.
//
//   const r = SH_PONG_RIVALS.pick('Turbo');            // or 'bot_4'; anybody unknown plays like Nova-7
//   createMatch({ bots: [false, true], level: 'normal', rivals: [null, r] });     // or names
//   r.name, r.avatarOf (name for SH.aiRobotRig and SH_AI), r.avatar, r.style, r.about (short, for the TV)
//   SH_PONG_RIVALS.line(r, 'hello' | 'point' | 'lost' | 'rally' | 'win' | 'loss')  // something to say, or ''
(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // pace: m/s, slowest and fastest. top, chop: how often it brushes up or cuts under; spin: how much.
  // wide: how far out it aims, metres. away: how much it plays to where you are not. attack: how often a
  // high ball is smashed. slip: mistakes of its own; tire: more of them with every stroke of a rally;
  // haste: how much a fast ball upsets it. feet: m/s. read: seconds before it moves. calm: seconds before it
  // serves. serve: strokes per m/s, slowest and fastest, and spin either way. echo: gives back what it got.
  const LIST = [
    {
      id: 'nova', name: 'Nova-7', avatar: '\u{1F916}', style: 'all-rounder', about: trKey('Does a bit of everything'),
      pace: [3.9, 4.9], top: 0.35, chop: 0.15, spin: 0.55, wide: 0.55, away: 0.4, attack: 0.75, slip: 0.09, tire: 0.009, haste: 1, feet: 1.95, read: 0.2, calm: 1.1, serve: [2.5, 5.5], cut: 0.4, echo: 0,
      lines: { hello: ['Paddle calibrated.', 'Let us begin.'], point: [trKey('As calculated.'), trKey('Expected.')], lost: [trKey('Recalculating\u2026'), trKey('Good angle.')], rally: [trKey('Impressive data!')], win: ['Match complete.'], loss: ['You exceed my model.'] },
    },
    {
      id: 'glitch', name: 'Glitch', avatar: '\u{1F47E}', style: 'spinner', about: trKey('Spins everything'),
      pace: [3, 4.3], top: 0.5, chop: 0.38, spin: 1, wide: 0.7, away: 0.25, attack: 0.6, slip: 0.075, tire: 0.007, haste: 0.8, feet: 2.15, read: 0.2, calm: 0.9, serve: [3, 5], cut: 0.9, echo: 0,
      lines: { hello: ['Sp-sp-spin time!', 'Which way is up?'], point: [trKey('Wheee!'), trKey('It c-c-curved!')], lost: [trKey('Oopsie.'), trKey('Error 404: ball.')], rally: [trKey('Don\u2019t st-stop!')], win: ['Not a bug!'], loss: ['Reboot? Again?'] },
    },
    {
      id: 'byte', name: 'Prof. Byte', avatar: '\u{1F9E0}', style: 'wall', about: trKey('Gets everything back'),
      pace: [2.9, 3.7], top: 0.1, chop: 0.4, spin: 0.5, wide: 0.4, away: 0.15, attack: 0.15, slip: 0.075, tire: 0.009, haste: 0.7, feet: 2.5, read: 0.17, calm: 1.5, serve: [2.2, 3.8], cut: 0.4, echo: 0,
      lines: { hello: ['Patience wins, my friend.', 'Shall we?'], point: [trKey('Patience.'), trKey('Quite so.')], lost: [trKey('Most irregular.'), trKey('Well struck!')], rally: [trKey('Splendid rally!')], win: ['Class dismissed.'], loss: ['Top marks to you.'] },
    },
    {
      id: 'turbo', name: 'Turbo', avatar: '\u{1F680}', style: 'hitter', about: trKey('Hits hard, misses more'),
      pace: [4.2, 5.7], top: 0.3, chop: 0, spin: 0.5, wide: 0.6, away: 0.5, attack: 1, slip: 0.13, tire: 0.01, haste: 0.8, feet: 2.3, read: 0.18, calm: 0.75, serve: [4.5, 7.5], cut: 0.2, echo: 0,
      lines: { hello: ['Full speed!', 'Ready? GO!'], point: [trKey('Zoom!'), trKey('Too fast!')], lost: [trKey('Too much gas!'), trKey('Speed bump!')], rally: [trKey('Faster! Faster!')], win: ['Chequered flag!'], loss: ['Out of fuel!'] },
    },
    {
      id: 'echo', name: 'Echo', avatar: '\u{1F6F0}\u{FE0F}', style: 'copycat', about: trKey('Plays your own shots back'),
      pace: [3.1, 4.4], top: 0.3, chop: 0.2, spin: 0.6, wide: 0.5, away: 0.3, attack: 0.6, slip: 0.04, tire: 0.005, haste: 0.7, feet: 2.2, read: 0.24, calm: 1.2, serve: [2.5, 5], cut: 0.5, echo: 0.75,
      lines: { hello: ['Hello\u2026 hello\u2026', 'Your serve\u2026 serve\u2026'], point: [trKey('Point\u2026 point\u2026')], lost: [trKey('Missed\u2026 missed\u2026')], rally: [trKey('Again\u2026 again\u2026')], win: ['Won\u2026 won\u2026'], loss: ['Well played\u2026 played\u2026'] },
    },
  ].map(r => Object.freeze({ ...r, avatarOf: r.name }));

  // slip, pace, feet, away, wide: times the rival's own. read: seconds more. lead: how much it eases off when
  // ahead and pulls itself together when behind. safe: a person's badly timed hit is played safely.
  // gravity: how fast the ball falls, m/s² (left out: the usual, about half of what is real).
  const LEVELS = {
    easy: { slip: 0.27, pace: 0.88, feet: 1.2, away: 0.2, wide: 0.8, read: 0.07, lead: 0.1, safe: true },
    normal: { slip: 0.24, pace: 1, feet: 1.12, away: 1, wide: 1, read: 0, lead: 0.05, safe: false },
    hard: { slip: 0.11, pace: 1.11, feet: 1.3, away: 1.4, wide: 1.15, read: -0.03, lead: 0.04, safe: false, gravity: 6.8 },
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
   * What the rival makes of the ball on its way. meet: { x, y, at }. seen: { pace, spin, wide (metres
   * it will come short), rally, lead, now }.
   * Returns { at, how: 'good' | 'late' | 'net' | 'long' | 'wide', cause, shot, go }: a mistake always has
   * a cause that can be seen from the sofa. go: when it starts to move.
   */
  function decide(r, level, meet, seen, random) {
    const high = meet.y > 1.16, shot = { kind: 'drive', spin: (random() - 0.4) * 0.5, force: random() }, roll = random();
    if (high && random() < r.attack) Object.assign(shot, { kind: 'smash', spin: 0.1 });
    else if (random() < r.echo) {
      shot.spin = clamp(seen.spin, -0.8, 0.8);
      shot.force = clamp((seen.pace - 3.1) / 3, 0, 1);
      shot.kind = shot.spin > 0.3 ? 'topspin' : shot.spin < -0.3 ? 'chop' : 'drive';
    } else if (roll < r.top) Object.assign(shot, { kind: 'topspin', spin: 0.32 + (r.spin - 0.32) * random() });
    else if (roll < r.top + r.chop) Object.assign(shot, { kind: 'chop', spin: -0.32 - (r.spin - 0.32) * random() });

    const why = {
      own: r.slip * (shot.kind === 'smash' ? 1.3 : 0.7 + shot.force * 0.6),
      pace: Math.max(0, seen.pace - 4) * 0.04 * r.haste,
      reach: seen.wide * 1.1,
      spin: Math.max(0, Math.abs(seen.spin) - 0.25) * 0.06,
      tired: r.tire * seen.rally * 1.5,
    };
    const sum = Object.values(why).reduce((a, b) => a + b, 0), risk = clamp(sum * level.slip * (1 + clamp(seen.lead, -5, 7) * level.lead), 0.012, 0.65);
    const plan = { at: meet.at + (random() - 0.5) * 0.05, how: 'good', cause: null, shot, go: seen.now + Math.max(0.1, r.read + level.read + (random() - 0.5) * 0.08) };
    if (random() >= risk) return plan;
    let left = random() * sum;
    plan.cause = Object.keys(why).find(k => (left -= why[k]) < 0) || 'own';
    const any = (...list) => list[Math.floor(random() * list.length)];
    if (plan.cause === 'pace') plan.how = any('late', 'late', 'net');
    else if (plan.cause === 'reach') plan.how = any('late', 'net', 'wide');
    else if (plan.cause === 'spin') plan.how = seen.spin > 0 ? 'long' : 'net';       // topspin jumps off the racket, backspin drops
    else if (plan.cause === 'tired') plan.how = any('net', 'net', 'late', 'long');
    else plan.how = shot.kind === 'chop' ? any('net', 'long') : any('net', 'long', 'wide');
    return plan;
  }

  // Most balls come to the forehand side, as people place them: that is the stroke that feels best.
  const FOREHAND = 0.7;
  /**
   * How far across the ball will be when the person meets it. person: { open: their forehand side, ±1,
   * body, reach: where they and their racket are }, all from the rival's side of the table.
   */
  function place(r, level, person, random) {
    const from = person.open * (person.reach - person.body);        // how far out to the forehand they stand
    const chance = clamp(FOREHAND - (from - 0.45) * 0.45 * r.away * level.away, 0.5, 0.85);
    const out = random() < chance ? 0.1 + (0.2 + r.wide * level.wide) * random() : -0.1 - (0.05 + 0.5 * r.wide * level.wide) * random();
    return person.body + person.open * out;
  }

  /** Where and how hard: { x, z, pace, spin, clear }. from: where the ball is struck, across. */
  function aim(r, level, shot, stretched, from, person, random) {
    // It lands on the way to where it is met, about four fifths there.
    const x = clamp((place(r, level, person, random) + 0.27 * from) / 1.27, -0.66, 0.66);
    if (stretched) return { x: x * 0.7, z: -(0.6 + random() * 0.35), pace: 2.7, spin: -0.1, clear: 0.16 };
    const pace = (shot.kind === 'smash' ? 5.2 : r.pace[0] + (r.pace[1] - r.pace[0]) * shot.force) * level.pace * (shot.kind === 'chop' ? 0.88 : 1);
    return { x, z: -(0.65 + random() * 0.45), pace, spin: shot.spin, clear: 0.05 };
  }

  /** The stroke it serves with: speed, spin and where it wants the ball to be met. */
  function serve(r, level, person, random) {
    return { speed: (r.serve[0] + (r.serve[1] - r.serve[0]) * random()) * level.pace, spin: (random() * 2 - 1) * r.cut, x: place(r, level, person, random) };
  }

  window.SH_PONG_RIVALS = { LIST, LEVELS, pick, levelOf, line, decide, aim, serve };
})();
