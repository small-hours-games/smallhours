// Small Hours Tennis on the TV: the course of a match. lib/3-match.js plays the ball, tv-lib/stage.js draws it;
// here phones, match, picture, words and sound meet. Each person sees the court from behind their own player (two
// people share the screen side by side).
(function () {
  'use strict';

  const { createFollower, mul, about } = window.SH_TENNIS_RACKET;
  const { COURT, R, netAt, fly } = window.SH_TENNIS_BALL;
  const { createMatch } = window.SH_TENNIS_MATCH;
  const { createPractice } = window.SH_TENNIS_PRACTICE;
  const rivals = window.SH_TENNIS_RIVALS, audio = window.SH_TENNIS_AUDIO;
  const { createStage } = window.SH_TENNIS_STAGE, { stake } = window.SH_TENNIS_BOARD, { HIT, DURATION } = window.SH_TENNIS_PLAYERS;
  const SIDES = ['#fb7185', '#38bdf8'], SUN = '#facc15', GOOD = '#7dffb0';
  // The texts here are keys of tr(), translated where they are said.
  const SHOTS = {
    fh: { flat: trKey('Forehand'), topspin: trKey('Forehand topspin'), slice: trKey('Forehand slice'), lob: trKey('Forehand lob'), drop: trKey('Forehand drop shot'), volley: trKey('Forehand volley'), smash: trKey('Smash##stroke') },
    bh: { flat: trKey('Backhand'), topspin: trKey('Backhand topspin'), slice: trKey('Backhand slice'), lob: trKey('Backhand lob'), drop: trKey('Backhand drop shot'), volley: trKey('Backhand volley'), smash: trKey('Smash##stroke') },
  };
  const HOLD = trKey('Hold your phone as if you\u2019re reading it'), SERVE = trKey('Your serve: lift to toss, then swing');
  const LESSON = { fh: trKey('Forehand: swing with the glass side'), bh: trKey('Backhand: swing with the back'), serve: trKey('Serve: lift to toss, then swing') };
  const TOUCH = { fh: trKey('Swipe up to hit'), bh: trKey('Swipe up to hit'), serve: trKey('Your serve: swipe up') };       // a phone without motion
  // Why the computer lost a point, for the one who made it happen
  const SLIPS = { pace: trKey('Too fast for {name}'), reach: trKey('{name} could not get there'), spin: trKey('{name} misread the spin'), tired: trKey('You wore {name} down') };
  const WON = { out: trKey('Out!##tennis'), net: trKey('Net!##tennis'), missed: trKey('Point!'), winner: trKey('Winner!##tennis') };
  const TOSS_UP = trKey('Swing when it is up');
  const WAIT_S = 18, LEARN_S = 22;      // nobody waits longer for a phone, nor for somebody to learn everything
  const RESEND_S = 1.2, FINAL_S = 1.6;  // the last point is seen to its end before the server closes the match
  const TELL_EVERY = 4;                 // strokes between two words about the wrong side of the racket
  const IN_TIME_S = 0.06;               // closer than this a miss was not about timing
  const SETTLE_S = 0.6;                 // the end of the last swing does not skip a replay
  const AWAY_S = 2.5;                   // a phone this long silent is gone
  const MOOD_S = 1.7;                   // cheering ends before the walk to the next serve
  const PERSON_T = 0.3;                 // a person's stroke is known when it hits: the arm starts here
  const LIVE = { live: true, away: false }, QUIET = { live: false, away: false }, GONE = { live: false, away: true };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sign = i => (i === 0 ? 1 : -1);

  let last = null, stage = null, match = null, ends = [], byId = {}, people = [], rival = null, wait = null, raf = null, muted = false;
  let step = 'warmup', clock = 0, startAt = null, aimedAt = null, counted = 9, flying = false, skips = new Set();
  let report = null, nextServe = null, slow = 0, power = 0, hitter = null, over = null, done = false;
  let filming = null, filmAt = 0, wordsDue = false, absent = null, absentWhy = '', clouded = false, gameEnd = null;     // clouded: a phone was away during this point. filming: null | 'replay' | 'pause'
  const land = { on: false, x: 0, z: 0, at: 0 }, hand = { x: 0, y: 0, z: 0 };    // the next bounce, and how far the ball in the hand is from the match's

  // What is drawn: the match writes it, a replay writes over it. All of it in metres on the court.
  const player = () => ({ x: 0, z: 0, pose: null, held: { q: [0, 0, 0, 1], p: null }, swing: null, stroke: { on: false, wing: 'fh', kind: 'flat', power: 0.6, t: 0, ball: null, met: { x: 0, y: 0, z: 0 } }, ballAt: null, mood: '', side: 'fh' });
  const pic = { balls: [0, 1].map(() => ({ x: 0, y: -1, z: 0, spin: 0 })), on: [false, false], players: [player(), player()], dt: 0, trail: null };
  const seen = { ball: pic.balls[0], shown: false, players: pic.players };

  const isBot = id => String(id).startsWith('bot_');
  const nameOf = id => (isBot(id) ? rivals.pick((last && last.rival) || id).name : (state.playerNames || {})[id] || (byId[id] && byId[id].name) || tr('Player'));
  const wall = () => performance.now() / 1000;
  const count = (of, end) => (last[of] || {})[end.id] || 0;
  const started = () => last.pointSerial > 0;            // the TV was loaded again in the middle of a match
  const goal = () => (last.gamesToWin > 1 ? tr('First to {n} games', { n: last.gamesToWin }) : tr('One game'));

  // --- Phones
  /** Numbers from a phone: a list of `n` finite ones within ±max, or null. */
  function numbers(list, n, max) {
    if (!Array.isArray(list) || list.length !== n || !list.every(Number.isFinite)) return null;
    return list.map(v => clamp(v, -max, max));
  }
  function turnOf(list) {
    const q = numbers(list, 4, 1), l = q && Math.hypot(...q);
    return l > 0.5 ? q.map(v => v / l) : null;
  }

  /** relayed: it came round by the server, because the direct line is down or lost this one. */
  function fromPhone(id, d, relayed) {
    const end = byId[id];
    if (!end || !d) return;
    if (d.type === 'racket') {
      const q = turnOf(d.q), p = numbers(d.p, 3, 0.5), v = numbers(d.v, 3, 40);
      if (!q || !p || !v || !Number.isFinite(d.t)) return;
      end.follow.push({ q, p, v, t: d.t }, wall());
      end.busy = !d.a;                                       // its get-ready step is open, after a reload or by its button
      if (d.a && !end.aimed) aimed(end);
      return;
    }
    if (!link.accept(id, d.iid)) return;
    if (d.type === 'skip') skip(end);
    else if (d.type === 'touch') { end.touch = !!d.on; end.sayUntil = 0; }
    else if (d.type === 'lift') { if (step === 'play') match.lift(end.i); else if (!flying) end.play.lift(); }
    else if (d.type === 'stroke') swung(end, d, !!relayed);
  }

  function swung(end, d, relayed) {
    const q = turnOf(d.q), v = numbers(d.v, 3, 40);
    if (!q || !v || !Number.isFinite(d.speed)) return;
    if (filming) { if (filming === 'replay' && clock - filmAt > SETTLE_S) stage.show.skip(); return; }
    const st = { q, v, speed: clamp(d.speed, 0, 40), side: d.side, swipe: d.side !== 'fh' && d.side !== 'bh', relayed };
    if (st.swipe) {
      // A swipe has no side: it takes the one the ball needs, and for a backhand the racket is turned round.
      const own = step === 'play' ? match.ends[end.i].side : end.play.side, serving = step === 'play' ? match.phase !== 'rally' : end.play.phase !== 'feed';
      st.side = serving ? 'fh' : own;
      if (st.side === 'bh') st.q = mul(q, about([0, 1, 0], Math.PI));
    }
    end.wing = st.side;
    if (step === 'play') match.stroke(end.i, st); else if (!flying) end.play.stroke(st);
  }

  /** The hand decides on which side the player stands, and which side of the racket looks at the ball. */
  function setLeft(end, left) {
    end.play.setLeft(left);
    match.setLeft(end.i, left);
    stage.setLeft(end.i, left);
  }

  function aimed(end) {
    end.aimed = true;
    if (aimedAt === null && ends.every(e => e.aimed)) aimedAt = clock;
    tellStep(end);
  }

  /** The warm-up ends when everybody wants it to; a replay when anybody does. */
  function skip(end) {
    if (filming) stage.show.skip();
    if (step !== 'warmup') return;
    skips.add(end.id);
    if (!stage.built || !allSkipped()) return;              // still building: it is looked at after that
    stage.show.skip();
    flying = false;
    beginMatch();
  }

  const allSkipped = () => people.every(e => skips.has(e.id));

  const link = SH.tvLink({ label: 'tennis-input', onMessage: (id, d) => fromPhone(id, d) });

  const relay = (end, payload) => send({ type: 'RTC_SIGNAL', toPlayerId: end.id, signal: { tnOut: payload } });
  function tell(end, payload) {
    if (!end.bot && !link.send(end.id, payload)) relay(end, payload);
  }
  /** The direct line may lose something. What a phone goes on showing takes the way that does not. */
  function sure(end, payload) { if (!end.bot) relay(end, payload); }
  const tellStep = end => sure(end, { type: 'step', step: filming === 'replay' ? 'replay' : step, ...(step === 'warmup' && end.play.lesson ? { lesson: end.play.lesson } : {}) });

  /** A phone that comes back may have missed what goes on; one that stays away is waited for only briefly. */
  function watchPhones(now) {
    for (const e of people) {
      const seat = (state.players || []).find(p => p.playerId === e.id), online = !seat || seat.connected !== false, heard = e.follow.latest();
      // One that plays by swipes sends nothing in between. One that streams is here, whatever the server says.
      const away = !e.follow.fresh(now) && (!online || (!e.touch && !!heard && now - heard.now > AWAY_S));
      if ((online && !e.online) || (e.away && !away)) tellStep(e);
      e.online = online;
      e.away = away;
    }
    // Against the computer the match waits, also until the phone is held ready again.
    const gone = step === 'play' && !done ? people.find(e => e.away || waitsFor(e)) || null : null, why = !gone ? '' : gone.away ? 'away' : 'busy';
    if (gone === absent && why === absentWhy) return;
    absent = gone;
    absentWhy = why;
    if (gone) awayWords();
    else { for (const e of ends) { say(e, ''); sure(e, { type: 'tip', text: '' }); } if (match.phase === 'serve') ends[match.server].waits = clock; }
  }
  const waitsFor = e => !!rival && e.aimed && e.busy && !e.touch;
  function awayWords() {
    const text = absentWhy === 'busy' ? tr(HOLD) : tr('{name}\u2019s phone is away', { name: nameOf(absent.id) });
    for (const e of ends) { say(e, text); if (e !== absent) sure(e, { type: 'tip', text }); }
  }

  // --- Words. One thing at a time: note and tip share a place, and a tip comes instead of the big words.
  const say = (end, text, seconds) => { stage.board.note(end.i, text, seconds); end.sayUntil = seconds ? clock + seconds : 0; };
  const shout = (end, text, detail, color, seconds) => stage.board.shout(end.i, text, detail, color, seconds);
  function tip(end, off, seconds) {
    const far = Math.abs(off) > 0.15;
    stage.board.tip(end.i, tr(off < 0 ? (far ? 'Too early' : 'A bit early') : (far ? 'Too late' : 'A bit late')), off, seconds);
    end.sayUntil = clock + seconds;
    end.timing = { off, until: clock + seconds };
  }

  /** What the next point can decide: { match, broken }, each an end or null. */
  const atStake = server => stake({ points: ends.map(e => count('points', e)), games: ends.map(e => count('games', e)), toWin: last.gamesToWin, server });
  function badge() {
    const { board } = stage, playing = last.phase === 'playing' && step === 'play', server = ends.findIndex(e => e.id === last.serverId);
    ends.forEach(e => board.score(e.i, (last.pointLabels || {})[e.id] || '0', count('games', e)));
    board.serving(playing && server >= 0 ? server : null, match.second);
    const s = playing && !report ? atStake(server) : { match: null, broken: null };
    board.matchPoint(s.match);
    board.breakPoint(s.broken);
  }

  // --- The warm-up: a flight over the place, then a ball to each side and a serve, then 3, 2, 1
  function beginMatch() {
    step = 'play';
    startAt = null;
    stage.cut();
    pic.on[0] = pic.on[1] = land.on = false;
    stage.board.count(0);
    stage.board.low(false);
    audio.count(true);
    for (const e of ends) {
      say(e, '');
      stage.board.tip(e.i, '');
      sure(e, { type: 'step', step: 'play' });
      shout(e, tr('Play!'), started() ? '' : rival ? `${rival.name}: ${tr(rival.about)}` : goal(), SUN);
      pic.players[e.i].stroke.on = false;
      // They walk to the first serve from where the warm-up left them.
      if (!e.bot) Object.assign(match.ends[e.i], { x: e.play.x * sign(e.i), z: e.play.z * sign(e.i) });
    }
    nextServe = clock + 1.1;
    badge();
  }

  function warmup() {
    const ready = aimedAt !== null, learned = people.every(e => e.play.learned) || started();
    if (startAt === null && (ready ? learned || clock - aimedAt > LEARN_S : clock > WAIT_S)) startAt = clock + (started() ? 1 : 3.4);
    for (const e of people) {
      if (e.sayUntil > clock) continue;
      const other = ends[1 - e.i], asked = !other.bot && skips.size;
      say(e, !e.aimed ? tr(HOLD) : startAt !== null ? '' : asked ? tr(skips.has(e.id) ? 'Waiting for {name}' : '{name} is ready. Press Skip to start', { name: nameOf(other.id) })
        : e.play.learned ? tr(other.aimed ? '{name} is still warming up' : 'Waiting for {name}', { name: nameOf(other.id) }) : tr((e.touch ? TOUCH : LESSON)[e.play.lesson] || ''));
    }
    if (startAt === null) return;
    const left = Math.ceil(startAt - clock);
    if (left <= 0) beginMatch(); else if (left <= 3 && left < counted) {
      counted = left;
      audio.count(false);
      stage.board.count(left);
    }
  }

  function practise(end, dt, pose) {
    const { play } = end, s = sign(end.i), b = play.ball, at = pic.balls[end.i], alone = people.length === 1, was = play.lesson;
    if (end.aimed && !flying) for (const e of play.step(dt)) {
      if (e.type === 'hit') {
        const hit = { ...e, x: e.x * s, z: e.z * s };
        strike(end, hit);
        tell(end, phoneHit(e));
        land.on = false;
        if (e.wrong) wrongSide(end, e);
        else if (e.serve) say(end, e.clean > 0 ? tr('Serve {n} km/h', { n: e.speed }) : '', 1.4); else praise(end, e);
      } else if (e.type === 'miss') { tip(end, e.off, 1.6); wave(end, e.wing); }
      else if (e.type === 'bounce') bounced({ ...e, x: e.x * s, z: e.z * s }, b, s);
      else if (e.type === 'net') { stage.fx.net(e.x * s, e.y); audio.net(); }
      else if (e.type === 'toss') { audio.toss(); say(end, tr(end.touch ? 'Swipe!' : TOSS_UP)); }
      else if (e.type === 'dropped') end.sayUntil = 0;
      else if (e.type === 'over') tell(end, { type: 'rest' });
    }
    if (play.lesson !== was) tellStep(end);
    pic.on[end.i] = play.on;
    at.x = b.x * s; at.y = b.y; at.z = b.z * s; at.spin = b.spin;
    const p = pic.players[end.i];
    p.x = play.x * s; p.z = play.z * s; p.side = play.side;
    p.ballAt = play.on && !held(0, 0, play.phase, at) ? at : null;
    p.mood = play.phase === 'serve' || play.phase === 'toss' ? play.phase : '';
    p.pose = pose;
    p.swing = swingOf(p, dt);
    inHand(end.i, at, play.phase, dt);
    // The computer plays the balls in, so that they come from somewhere.
    const bot = alone && ends.find(e => e.bot);
    if (bot) {
      const r = pic.players[bot.i], since = play.clock - play.fedAt;
      if (since >= 0 && since < 0.02 && play.phase === 'feed') { swingAt(bot, 'fh', 'flat', 0.35, at, PERSON_T); audio.hit({ kind: 'flat', power: 0.25, x: at.x }); land.on = false; }
      r.ballAt = p.ballAt;
      pic.trail = play.on && (play.phase === 'feed' || play.phase === 'away') ? at : null;
      if (play.phase === 'feed' && !land.on && b.vz > 0) landing(at, b.vx * s, b.vy, b.vz * s, b.spin, play.clock);
      if (land.on && (play.phase !== 'feed' || b.z > land.z * s)) land.on = false;
      stage.fx.target(land.x, land.z, land.on ? Math.max(0, land.at - play.clock) : false);
    }
  }

  // --- The ball in the hand of the one who serves: it leaves from there, and is where the match says soon after
  function inHand(i, at, phase, dt) {
    if (phase === 'serve') {
      const v = stage.hold;
      stage.bodies[i].tossHand(v);
      hand.x = v.x - at.x; hand.y = v.y - at.y; hand.z = v.z - at.z;
    } else if (phase === 'toss') { const k = Math.exp(-dt * 7); hand.x *= k; hand.y *= k; hand.z *= k; } else return;
    at.x += hand.x; at.y += hand.y; at.z += hand.z;
  }

  /** In front of the body, where the one who serves cannot look at it and nobody has to see it through them. */
  const held = (i, server, phase, at) => i === server && (phase === 'serve' || (phase === 'toss' && at.y < 1.7));

  // --- Strokes on the screen
  function swingAt(end, wing, kind, force, ball, t) {
    const s = pic.players[end.i].stroke;
    s.t = s.on && s.t < HIT ? Math.max(t, s.t) : t;           // it was swinging already
    s.on = true;
    s.wing = wing;
    s.kind = kind;
    s.power = force;
    if (ball) { s.met.x = ball.x; s.met.y = ball.y; s.met.z = ball.z; }
    s.ball = ball ? s.met : null;
  }
  /** A swing that meets nothing. */
  function wave(end, wing) { swingAt(end, wing, 'flat', 0.5, null, PERSON_T); }
  function swingOf(p, dt) {
    const s = p.stroke;
    if (!s.on) return null;
    s.t += dt / DURATION;
    if (s.t > 1) s.on = false;
    return s.on ? s : null;
  }
  /** What the arm of end i does. The computer's stroke is known beforehand, a person's from the moment it is swung. */
  function strokeOf(end, dt) {
    const p = pic.players[end.i], e = match.ends[end.i], s = p.stroke;
    if (end.bot) {
      const plan = e.plan, at = plan && plan.at + (plan.how === 'late' ? 0.13 : 0), t = plan ? HIT + (match.clock - at) / DURATION : 2;
      if (t >= 0 && t <= 1) {
        const serve = plan.how === 'serve';
        s.on = true; s.t = t; s.ball = null;
        s.wing = serve ? 'serve' : e.side;
        s.kind = plan.shot.kind;
        s.power = plan.shot.force ?? 0.7;
        return s;
      }
      return swingOf(p, dt);
    }
    if (match.phase === 'rally' && e.stroke) {
      // Swung a little early: the ball still has to come, and the arm waits for it on the way.
      const meet = match.meeting(), b = match.ball, left = meet && Math.abs(b.vz) > 1 ? Math.max(0, Math.abs(meet.z - b.z) - 1.1) / Math.abs(b.vz) : 0;
      if (!s.on || s.t > HIT) { swingAt(end, e.stroke.side, 'flat', 0.6, null, 0); s.t = 0; }
      s.t = Math.max(s.t, clamp(HIT - left / DURATION, 0.05, PERSON_T));
      return s;
    }
    return swingOf(p, dt);
  }

  // --- The course of the match
  function serveNext() {
    if (nextServe === null || clock < nextServe || report || last.phase !== 'playing') return;
    const i = Math.max(0, ends.findIndex(e => e.id === last.serverId)), a = count('points', ends[0]) + count('games', ends[0]) * 3, b = count('points', ends[1]) + count('games', ends[1]) * 3;
    // The computer waits until a replay is over. A person need not: a toss ends it.
    if (filming === 'pause' || (filming && ends[i].bot)) return;
    nextServe = null;
    hitter = null;
    clouded = false;
    const second = match.second;
    match.serve(i, { second, side: last.serveSide, leads: [a - b, b - a] });
    stage.show.rallyStarts();
    stage.board.rally(0);
    audio.rally(0);
    for (const e of ends) { e.mood = ''; if (!filming) tellStep(e); }
    if (!second) ends[i].serves += 1;
    badge();
    if (filming) wordsDue = true; else serveWords();
  }

  function serveWords() {
    wordsDue = false;
    if (match.phase !== 'serve') return;
    const server = ends[match.server], [a, b] = ends.map(e => count('points', e)), s = atStake(match.server), first = !match.second;
    for (const e of ends) {
      if (first && s.match !== null) shout(e, tr('Match point'), nameOf(ends[s.match].id), SUN);
      else if (first && s.broken !== null) shout(e, tr('Break point'), nameOf(ends[s.broken].id), SUN);
      else if (first && a >= 3 && a === b) shout(e, tr('Deuce'), tr('Two points in a row win the game'), SUN);
      // Said twice, and again to somebody who waits: after that the mark in the score is enough.
      say(e, e === server && !e.bot ? (!e.aimed ? tr(HOLD) : e.serves <= 2 ? serveHow(e) : '') : '');
      if (e.advice) { sure(e, { type: 'tip', text: e.advice }); e.advice = ''; }
    }
    if (first) { if (s.match !== null) audio.call('match point'); else if (s.broken !== null) audio.call('break point'); else if (a >= 3 && a === b) audio.call('deuce'); }
    server.waits = clock + 4;
    if (absent) awayWords();
  }
  const serveHow = e => tr(e.touch ? TOUCH.serve : SERVE);

  /** The score goes to the server through a phone, again and again until it is in. */
  function sendReport() {
    if (!report || clock < report.next) return;
    const to = people[report.tries % people.length];
    report.tries += 1;
    report.next = clock + RESEND_S;
    send({ type: 'RTC_SIGNAL', toPlayerId: to.id, signal: { tnPoint: { winnerId: report.winnerId, serial: report.serial, call: report.call } } });
  }

  function pointWon(e) {
    const won = ends[e.winner], lost = ends[1 - e.winner], mine = count('points', won) + 1, game = mine >= 4 && mine - count('points', lost) >= 2;
    const final = game && count('games', won) + 1 >= last.gamesToWin;
    report = { winnerId: won.id, call: e.why, serial: (last.pointSerial || 0) + 1, tries: 0, next: final ? clock + FINAL_S : 0 };
    gameEnd = game && !final ? { winner: won.i, title: tr('Game, {name}', { name: nameOf(won.id) }), games: ends.map(x => count('games', x) + (x === won ? 1 : 0)) } : null;
    for (const x of ends) say(x, '');
    stage.board.matchPoint(null);
    stage.board.breakPoint(null);
    stage.board.call(e.why, { winner: e.winner, server: match.server, rally: e.rally });
    if (rival) {
      const line = !final && Math.random() < 0.3 ? rivals.line(rival, e.rally >= 12 ? 'rally' : won.bot ? 'point' : 'lost') : '';
      const detail = lost.bot && SLIPS[e.slip] ? tr(SLIPS[e.slip], { name: rival.name }) : line ? `${rival.name}: ${tr(line)}` : '';
      if (detail && !won.bot && WON[e.why] && e.rally < 10) shout(won, tr(WON[e.why]), detail, GOOD, 1.7);
    }
    // Lost on timing: by how much says more than any big word.
    const off = e.why === 'double' ? null : e.off;
    if (!lost.bot && Number.isFinite(off) && Math.abs(off) > IN_TIME_S && (e.why === 'missed' || e.why === 'winner')) {
      shout(lost, '');
      tip(lost, off, 1.7);
      lost.advice = tr(off < 0 ? 'Wait a little longer before you swing' : 'Swing a little sooner');
    }
    won.mood = 'win';
    lost.mood = 'lose';
    won.moodUntil = lost.moodUntil = final ? Infinity : clock + MOOD_S;
    for (const end of ends) tell(end, { type: 'point', won: end === won, why: e.why, ...(rival ? {} : { sound: true }) });
    stage.fx.point(won.i);
    land.on = false;
    stage.arena.cheer(Math.min(1, 0.45 + e.rally * 0.05));
    audio.crowd(Math.min(1, 0.3 + e.rally * 0.05 + (game ? 0.2 : 0)));
    if (e.why === 'ace') audio.call('ace'); else if (e.why === 'out') audio.call('out'); else if (e.why === 'double') audio.call('fault');
    if (game && !final) audio.game(!won.bot); else if (rival) audio.point(!won.bot);
    if (final) { slow = 1.1; over = won; nextServe = null; } else stage.show.rallyEnds(e.winner, e.rally, { why: e.why, game });
  }

  const phoneHit = e => ({ type: 'hit', kind: e.kind, wing: e.wing, power: e.power, spin: e.spin, clean: e.clean, off: e.off, volley: e.volley });
  const heardAt = x => (people.length === 1 ? x * sign(people[0].i) : x);

  /** A hit as it is seen and heard, in the match, the warm-up and, softly, in a replay. */
  function strike(end, e, again) {
    stage.fx.hit(e, { ...e, clean: end.bot || e.serve ? 0 : e.clean });
    power = e.power;
    audio.hit({ ...e, again: false, x: heardAt(e.x), phone: !end.bot && !again, power: again ? e.power * 0.4 : e.power });
    if (!end.bot && !again) swingAt(end, e.serve ? 'serve' : e.wing, e.kind, e.power, e, PERSON_T);
    if (e.kind === 'smash' && !again) stage.arena.cheer(0.4);
  }

  const wrongSide = (end, e) => say(end, tr(e.wing === 'fh' ? 'That was the glass side' : 'That was the back'), 1.4);

  function praise(end, e) {
    const own = SHOTS[e.wing] || SHOTS.fh;
    if (!own[e.kind]) { say(end, ''); return; }
    const shot = tr(own[e.volley && e.kind !== 'smash' ? 'volley' : e.kind]);
    say(end, e.clean > 0.9 ? tr('Perfect! {shot}', { shot }) : `${shot} ${e.speed} km/h`, 1.2);
  }

  function bounced(e, ball, view = heardAt(1)) {
    const { fx, arena } = stage;
    fx.bounce(e.x, e.z, arena.surface, ball.spin, e.power);
    if (e.n <= 2) arena.bounce(e.x, e.z, e.in, Math.atan2(ball.vx, ball.vz));
    audio.bounce(match.surface, Math.hypot(ball.vx, ball.vz), { x: e.x * view, z: e.z * view });
  }

  /** Where and when the ball comes down first. */
  function landing(from, vx, vy, vz, spin, now) {
    const b = { x: from.x, y: from.y, z: from.z, vx, vy, vz, spin };
    land.on = false;
    for (let t = 0; t < 4; t += 1 / 60) {
      const z = b.z;
      fly(b, 1 / 60);
      if (z * b.z <= 0 && Math.abs(b.x) < COURT.postX && b.y < netAt(b.x)) return;
      if (b.y > R) continue;
      land.on = true; land.x = b.x; land.z = b.z; land.at = now + t;
      return;
    }
  }
  const landsNext = () => { const b = match.ball; if (ends[1 - hitter].bot) land.on = false; else landing(b, b.vx, b.vy, b.vz, b.spin, match.clock); };

  function hitSeen(e) {
    const end = ends[e.by], first = !e.again, frame = audio.isFrame(e) && !end.bot && !e.serve;
    hitter = e.by;
    landsNext();
    if (first) {
      strike(end, e);
      tell(end, phoneHit(e));
      const n = match.rally;
      stage.board.rally(n);
      audio.rally(n);
      if (n >= 5) for (const x of people) tell(x, { type: 'rally', n });
      if (n >= 8) stage.arena.cheer(Math.min(0.25, 0.08 + n * 0.01));
    } else { stage.fx.hit(e, { ...e, clean: e.clean }); power = e.power; }
    if (first) end.untold -= 1;
    if (e.serve) { say(end, ''); stage.board.speed(e.speed); }
    else if (e.wrong && !end.bot && end.untold <= 0) { end.untold = TELL_EVERY; wrongSide(end, e); }
    else if (frame) { if (Math.abs(e.off) > IN_TIME_S) tip(end, e.off, 1.2); else say(end, tr('Off the frame'), 1.2); }
    else praise(end, e);
  }

  function played(e) {
    if (e.type === 'hit') hitSeen(e);
    else if (e.type === 'toss') {
      const end = ends[e.by];
      audio.toss();
      tell(end, { type: 'toss' });
      say(end, end.serves <= 2 ? tr(end.touch ? 'Swipe!' : TOSS_UP) : '');
    } else if (e.type === 'dropped') say(ends[e.by], serveHow(ends[e.by]));
    else if (e.type === 'miss') { if (!ends[e.by].bot) wave(ends[e.by], e.wing); }
    else if (e.type === 'fault') {
      land.on = false;
      if (e.second) return;                                  // the point that follows says it
      stage.board.call('fault', { server: e.by });
      audio.call('fault');
      for (const x of people) tell(x, { type: 'fault' });
    } else if (e.type === 'point') pointWon(e);
    else if (e.type === 'ready') { nextServe = clock + 0.25; for (const end of ends) tell(end, { type: 'rest' }); } else if (filming) return;       // what is left of the last point under a replay
    else if (e.type === 'bounce') { land.on = false; bounced(e, match.ball); }
    else if (e.type === 'cord') { stage.fx.net(e.x, e.y); audio.cord(); landsNext(); }
    else if (e.type === 'net') {
      stage.fx.net(e.x, e.y);
      audio.net();
      land.on = false;
      if (hitter !== null) tell(ends[hitter], { type: 'net' });
    }
  }

  function rally(dt, lives, poses) {
    serveNext();
    sendReport();
    const server = ends[match.server];
    if (absent && match.phase !== 'serve') clouded = true;
    if (match.phase === 'serve' && !server.bot && !filming && !absent && clock > server.waits) { server.waits = Infinity; say(server, server.aimed ? serveHow(server) : tr(HOLD)); }
    for (const e of match.step(dt, lives)) { stage.show.mark(e); played(e); }
    const b = match.ball, on = match.phase !== 'idle' && !done, at = pic.balls[0];
    at.x = b.x; at.y = b.y; at.z = b.z; at.spin = b.spin;
    pic.on[0] = seen.shown = on;
    pic.on[1] = false;
    pic.trail = on && (match.phase === 'rally' || match.phase === 'point') ? at : null;
    if (match.phase === 'serve' || match.phase === 'toss') inHand(match.server, at, match.phase, dt);
    for (const end of ends) {
      const p = pic.players[end.i], e = match.ends[end.i];
      if (clock > end.moodUntil) end.mood = '';
      p.x = e.x; p.z = e.z; p.side = e.side;
      p.pose = poses[end.i];
      p.ballAt = on && !held(end.i, match.server, match.phase, at) ? at : null;
      p.swing = strokeOf(end, dt);
      p.mood = p.swing ? '' : end.i === match.server && (match.phase === 'serve' || match.phase === 'toss') ? match.phase : end.mood;
    }
    stage.fx.target(land.x, land.z, land.on && !filming ? Math.max(0, land.at - match.clock) : false);
    stage.show.record(dt, seen);
  }

  // --- A replay and the ending write their own picture over the match's
  function film(s) {
    if (s.cut) for (const p of stage.bodies) p.cut();
    if (s.prime) { s.players.forEach((p, i) => stage.player(i, s.dt, p)); return; }
    const at = pic.balls[0];
    at.x = s.ball.x; at.y = s.ball.y; at.z = s.ball.z; at.spin = s.ball.spin;
    pic.on[0] = s.shown;
    pic.dt = s.dt;
    if (s.jump) { stage.fx.trail(false); stage.fx.update(2); }
    pic.trail = s.shown && !s.jump ? at : null;
    pic.film = s.players;
    stage.fx.target(0, 0, false);
    for (const e of s.marks) {
      if (e.type === 'hit') strike(ends[e.by], { ...e, x: at.x, y: at.y, z: at.z }, true);
      else if (e.type === 'bounce') stage.fx.bounce(e.x, e.z, stage.arena.surface, at.spin, e.power);
      else if (e.type === 'net' || e.type === 'cord') stage.fx.net(e.x, e.y);
    }
  }

  /** The best points once more in slow motion, and between two games a look at the score. */
  function between(dt) {
    const { show, board, cameras } = stage;
    if (!filming) {
      const kind = show.wantsReplay() && !clouded ? 'replay' : gameEnd && show.wantsPause() ? 'pause' : null;
      if (!kind || last.phase !== 'playing' || (kind === 'replay' && report)) return;
      filming = kind;
      filmAt = clock;
      for (const e of ends) {
        e.cut = e.timing && e.timing.until > clock ? e.timing.off : null;
        say(e, ''); board.tip(e.i, ''); shout(e, ''); if (kind === 'replay') tellStep(e);
      }
    }
    const on = filming === 'replay' ? show.replay(dt, film, cameras) : show.pause(dt, gameEnd, cameras);
    if (on) return;
    const was = filming;
    filming = null;
    gameEnd = null;
    if (was === 'replay') for (const e of ends) tellStep(e);
    if (nextServe !== null) nextServe = Math.max(nextServe, clock + 0.3);
    if (wordsDue) serveWords(); else if (absent) awayWords();
    // Why the point was lost, once more: the replay came before it could be read.
    if (match.phase === 'point' || match.phase === 'idle') for (const e of ends) if (e.cut !== null) tip(e, e.cut, 1.6);
  }

  function frame(real) {
    clock += real;
    let dt = real;
    if (slow > 0) { slow -= real; dt *= 0.32; }
    const now = wall();
    watchPhones(now);
    const lives = [LIVE, LIVE], poses = [null, null];
    for (const e of people) {
      const s = e.follow.at(now), own = pic.players[e.i].held;
      lives[e.i] = e.away || waitsFor(e) ? GONE : e.follow.fresh(now) || e.touch ? LIVE : QUIET;
      if (s && !e.touch) { own.q = s.q; own.p = s.p; poses[e.i] = own; }
    }
    const { show, cameras, arena, fx } = stage;
    pic.dt = dt;
    pic.trail = null;
    pic.film = null;
    if (step === 'warmup' && !flying) warmup();
    if (step === 'warmup') {
      match.step(dt, lives);                                 // the computer's player walks about
      const bot = ends.find(e => e.bot);
      if (bot) { const p = pic.players[bot.i], e = match.ends[bot.i]; p.x = e.x; p.z = e.z; p.mood = ''; p.swing = swingOf(p, dt); }
      for (const end of people) practise(end, dt, poses[end.i]);
    } else rally(dt, lives, poses);

    for (const e of people) {
      const own = step === 'play' ? 0 : e.i, meet = step === 'play' && match.phase === 'rally' ? match.meeting() : null;
      stage.eye(e.i, dt, pic.players[e.i], pic.on[own] ? pic.balls[own] : null, meet && meet.end === e.i ? meet : null);
    }
    if (flying) { flying = show.intro(real, cameras); if (!flying) stage.board.low(false); }
    else if (over) { if (show.ending(real, over.i, cameras, film)) fx.point(over.i); } else if (step === 'play') between(real);
    if (show.jumped()) stage.cut();

    const wide = show.wide();
    if (over && done) stage.board.low(wide);                 // beside the cup the words go under the winner
    for (const i of [0, 1]) stage.ball(i, pic.balls[i], pic.on[i], step === 'warmup');
    for (const i of [0, 1]) stage.player(i, pic.dt, (pic.film || pic.players)[i]);
    arena.watch(pic.trail);
    fx.trail(!!pic.trail, pic.trail, pic.trail ? pic.trail.spin : 0, power);
    fx.update(pic.dt);
    arena.update(dt);
    stage.board.update(real);
    stage.render(wide);
  }

  function startLoop() {
    let before = performance.now();
    const tick = t => {
      raf = requestAnimationFrame(tick);
      const ms = Math.max(0, t - before);
      before = t;
      stage.governor.tick(ms);
      frame(Math.min(0.05, ms / 1000));
    };
    raf = requestAnimationFrame(tick);
  }

  function finish() {
    const won = byId[last.winner];
    if (!won || done || !stage.built) return;
    done = true;
    over = won;
    step = 'play';
    flying = false;
    nextServe = report = absent = gameEnd = null;
    wordsDue = land.on = false;
    if (filming) { stage.show.skip(); filming = null; }
    match.phase = 'idle';                                    // after a surrender the point was still being played
    const gone = last.surrenderedBy || last.leftBy, score = { a: count('games', won), b: count('games', ends[1 - won.i]) };
    const detail = gone ? tr(last.surrenderedBy ? '{name} gave up' : '{name} left', { name: nameOf(gone) }) : last.gamesToWin > 1 ? tr('Games {a} \u2013 {b}', score) : tr('What a match');
    badge();
    stage.fx.target(0, 0, false);
    for (const e of ends) {
      e.mood = e === won ? 'win' : 'lose';
      e.moodUntil = Infinity;
      say(e, '');
      stage.board.tip(e.i, '');
      // Two people see one picture of the winner: there it cannot say "you".
      shout(e, e === won && rival ? tr('You win!') : tr('{name} wins!', { name: nameOf(won.id) }), detail, SUN, 600);
    }
    stage.arena.cheer(3);
    audio.crowd(1);
    audio.win(!won.bot);
  }

  /** Everything but the picture: phones can get ready while the TV builds it. */
  function prepare(box) {
    rival = last.players.some(isBot) ? rivals.pick(last.rival) : null;
    byId = {};
    ends = last.players.slice(0, 2).map((id, i) => byId[id] = { id, i, name: nameOf(id), bot: isBot(id), touch: false, online: true, away: false, busy: false, untold: 0, timing: null, cut: null, aimed: isBot(id), follow: createFollower(), play: createPractice({ surface: last.place === 'seaside' ? 'clay' : 'hard' }), mood: '', moodUntil: 0, sayUntil: 0, serves: started() ? 2 : 0, waits: Infinity, advice: '' });
    people = ends.filter(e => !e.bot);
    match = createMatch({ bots: ends.map(e => e.bot), level: last.level, rivals: ends.map(e => (e.bot ? rival : null)), place: last.place });
    stage = createStage(box, {
      place: last.place, seats: people.map(e => e.i),
      players: ends.map(e => ({ id: e.id, name: nameOf(e.id), avatar: e.bot ? rival.avatar : (state.playerAvatars || {})[e.id] || '\u{1F3BE}', robot: e.bot ? rival.avatarOf : null, color: SIDES[e.i] })),
    });
    for (const e of people) link.connect(e.id);
    // Each half says itself who is getting ready, and the warm-up runs meanwhile: no list, no start signal.
    wait = SH.waitForReady({ box: null, players: ends, onReady(id, r) { setLeft(byId[id], r.left); aimed(byId[id]); }, onStart() {} });
  }

  function render(msg) {
    const fresh = !last;
    // The last message of a match that was given up has a winner, but no players and no score.
    last = { ...last, ...msg };
    if (report && msg.pointSerial >= report.serial) report = null;
    if (stage && stage.built) { badge(); if (msg.phase === 'finished') finish(); }
    const content = document.getElementById('gameContent');
    if (!fresh || !content || content.querySelector('.tn-tv')) return;
    content.innerHTML = `<div class="tn-tv"><div id="tnStage" class="tn-stage"></div><div id="tnLoading" class="tn-loading"><b>${tr(HOLD)}</b><span>${tr('Rolling the court')}</span></div></div>`;
    const box = document.getElementById('tnStage'), loading = document.getElementById('tnLoading');
    prepare(box);
    const mine = stage;
    SH.loadThree().then(async THREE => {
      if (stage !== mine || !await mine.build(THREE) || stage !== mine) return;
      mine.hold = new THREE.Vector3();
      mine.built = true;
      loading.remove();
      audio.setMuted(muted);
      audio.place(mine.arena.ambience);
      badge();
      if (last.phase === 'finished') finish();
      else if (allSkipped()) beginMatch();
      else if (!started()) { flying = true; mine.board.low(true); }
      window.__tennis = { stage, match, info: () => ({ step, clock, filming, flying, done }) };      // for measuring on the TV
      startLoop();
    }).catch(err => {
      if (stage !== mine) return;
      console.error('[tennis]', err);
      loading.textContent = tr('The court could not be loaded. Go back to the lobby and start again.');
    });
  }

  function leave() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    link.close();
    wait?.close();
    audio.stop();
    stage?.close();
    window.__tennis = null;
    last = stage = match = wait = rival = report = startAt = aimedAt = nextServe = hitter = over = filming = gameEnd = absent = null;
    ends = [];
    people = [];
    byId = {};
    skips = new Set();
    step = 'warmup';
    clock = slow = power = 0;
    counted = 9;
    absentWhy = '';
    flying = wordsDue = done = clouded = land.on = false;
    pic.on[0] = pic.on[1] = false;
    pic.film = null;
    for (const p of pic.players) { p.stroke.on = false; p.swing = p.pose = p.ballAt = null; p.mood = ''; }
  }

  SH.registerGame('tennis', {
    figures: '3d',
    render,
    onLeave: leave,
    onMute(m) { muted = m; audio.setMuted(m); },
    onRtcSignal(msg) {
      const id = msg.fromPlayerId, sig = msg.signal;
      if (!id || !sig || (sig.getReady && !wait) || wait?.signal(id, sig)) return;
      if (sig.rtcHello && byId[id]) tellStep(byId[id]);
      if (sig.tnIn) fromPhone(id, { ...sig.tnIn, iid: sig.iid }, true);
      else link.signal(id, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const { players = [], games = {}, points = {}, pointLabels = {}, bestOf = 3, rival: who } = { ...last, ...msg };
      const ids = players.slice().sort((a, b) => (games[b] || 0) - (games[a] || 0) || (points[b] || 0) - (points[a] || 0));
      // The seat is the platform's, the character the game's own.
      return { entries: ids.map((id, i) => ({ id, name: isBot(id) ? rivals.pick(who || id).name : names[id] || nameOf(id), valueText: `${games[id] || 0} G \u00b7 ${pointLabels[id] || '0'}`, rank: i + 1 })), roundLabel: bestOf > 1 ? tr('Best of {n} games', { n: bestOf }) : tr('One game') };
    },
  });
})();
