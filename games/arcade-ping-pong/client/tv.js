// Small Hours Ping Pong on the TV: the course of a match. lib/5-match.js plays the ball, lib/stage.js
// draws it; here phones, match, picture, words and sound meet. Each person sees the table from their own
// end (two people share the screen side by side).
(function () {
  'use strict';

  const { createFollower, turn } = window.SH_PONG_RACKET;
  const { createStance } = window.SH_PONG_HAND;
  const { createPractice } = window.SH_PONG_PRACTICE;
  const { createMatch, UPRIGHT } = window.SH_PONG_MATCH;
  const { createStage } = window.SH_PONG_STAGE;
  const rivals = window.SH_PONG_RIVALS;
  const audio = window.SH_PONG_AUDIO;
  const SIDES = ['#fb7185', '#38bdf8'], SUN = '#facc15', GOOD = '#7dffb0', BAD = '#ffb4bf', DEAD = '#94a3b8';
  // The texts here are keys of tr(), translated where they are said.
  const SHOTS = {
    fh: { topspin: trKey('Forehand topspin'), chop: trKey('Forehand backspin'), drive: trKey('Forehand drive'), lob: trKey('Forehand lob'), smash: trKey('Forehand smash') },
    bh: { topspin: trKey('Backhand topspin'), chop: trKey('Backhand backspin'), drive: trKey('Backhand drive'), lob: trKey('Backhand lob'), smash: trKey('Backhand smash') },
    none: { topspin: trKey('Topspin'), chop: trKey('Backspin'), drive: trKey('Drive##pingpong'), lob: trKey('Lob##stroke'), smash: trKey('Smash##stroke') },
  };
  const LESSON = { fh: trKey('Forehand: swing with the glass side'), bh: trKey('Backhand: swing with the back') };
  const HOLD = trKey('Hold your phone as if you\u2019re reading it'), SERVE = trKey('Your serve: lift to toss, then swing');
  const TOUCH = { lesson: trKey('Swipe up to hit'), serve: trKey('Your serve: swipe up') };       // a phone without motion
  // Why the computer lost a point, for the one who made it happen
  const SLIPS = { pace: trKey('Too fast for {name}'), reach: trKey('Out of {name}\u2019s reach'), spin: trKey('{name} misread the spin'), tired: trKey('You wore them down') };
  const LOST = { net: trKey('Net##pingpong'), out: trKey('Out##pingpong'), fault: trKey('Fault##pingpong'), ace: trKey('Ace##pingpong') };
  const WAIT_S = 18, LEARN_S = 16;      // nobody waits longer for a phone, nor for somebody to learn both sides
  const RESEND_S = 1.2, FINAL_S = 1.6;  // the last point is seen to its end before the server closes the match
  const IN_TIME_S = 0.045;              // closer than this a miss was not about timing
  const SETTLE_S = 0.6;                 // the end of the last swing does not skip a replay
  const AWAY_S = 2.5;                   // a phone this long silent is gone
  const STILL = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live: false }, GONE = { ...STILL, away: true };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let last = null, stage = null, match = null, ends = [], byId = {}, people = [], rival = null, wait = null, raf = null, muted = false;
  let step = 'warmup', clock = 0, startAt = null, aimedAt = null, counted = 9, flying = false, skips = new Set();
  let report = null, nextServe = null, slow = 0, power = 0, hitter = null, over = null, done = false;
  let replaying = false, replayAt = 0, wordsDue = false, filmed = null, jumped = false, absent = null;

  // What is drawn: the match writes it, a replay writes over it. Ball in the world, the rest seen from its end.
  const pic = { balls: [0, 1].map(() => ({ x: 0, y: -1, z: 0, spin: 0 })), on: [false, false], rackets: [0, 1].map(() => ({ at: [0, 0, 0], q: UPRIGHT, side: 'fh', body: 0, twist: 0, blade: 0 })), dt: 0 };
  const seen = { ball: pic.balls[0], shown: false, rackets: pic.rackets };

  const isBot = id => String(id).startsWith('bot_');
  const nameOf = id => (isBot(id) ? rivals.pick((last && last.rival) || id).name : (state.playerNames || {})[id] || (byId[id] && byId[id].name) || tr('Player'));
  const wall = () => performance.now() / 1000;
  const scoreOf = end => (last.scores || {})[end.id] || 0;
  const started = () => last.pointSerial > 0;            // the TV was loaded again in the middle of a match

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
      const q = turnOf(d.q), p = numbers(d.p, 3, 0.5), v = numbers(d.v, 3, 40), w = numbers(d.w, 3, 60);
      if (!q || !p || !v || !Number.isFinite(d.t)) return;
      end.follow.push({ q, p, v, w, t: d.t }, wall());
      if (d.a && !end.aimed) aimed(end);
      return;
    }
    if (!link.accept(id, d.iid)) return;
    if (d.type === 'skip') skip(end);
    else if (d.type === 'touch') { end.touch = !!d.on; end.sayUntil = 0; }
    else if (d.type === 'lift') { if (step === 'play') match.lift(end.i); } else if (d.type === 'stroke') {
      const q = turnOf(d.q), v = numbers(d.v, 3, 40);
      if (!q || !v || !Number.isFinite(d.speed)) return;
      const st = { q, v, speed: clamp(d.speed, 0, 40), relayed: !!relayed };
      if (d.side === 'fh' || d.side === 'bh') st.side = d.side;
      st.left = !!end.left;
      if (replaying) { if (clock - replayAt > SETTLE_S) stage.show.skip(); return; }
      end.stance.struck(st.side);
      if (step === 'play') { timed(end, st); match.stroke(end.i, st); } else end.play.stroke(st);
    }
  }

  /** How much too early or late the hardest swing at this ball was, in seconds, as the match counts it. */
  function timed(end, { speed, side }) {
    const meet = match.phase === 'rally' && hitter !== end.i ? match.meeting() : null;
    if (meet && !(end.swung && end.swung.speed > speed)) end.swung = { speed, off: match.clock - meet.at - match.lag(end.i, side) };
  }

  /** The hand decides on which side the racket waits, and on which side of it the player stands. */
  function setLeft(end, left) {
    end.left = left;
    end.play.hand.setLeft(left);
    match.ends[end.i].hand.setLeft(left);
    end.stance.setLeft(left);
    stage.setLeft(end.i, left);
  }

  function aimed(end) {
    end.aimed = true;
    if (aimedAt === null && ends.every(e => e.aimed)) aimedAt = clock;
    tellStep(end);
  }

  /** The warm-up ends when everybody wants it to; a replay when anybody does. */
  function skip(end) {
    if (replaying) stage.show.skip();
    if (step !== 'warmup') return;
    skips.add(end.id);
    if (!stage.built || !allSkipped()) return;              // still building: it is looked at after that
    stage.show.skip();
    flying = false;
    beginMatch();
  }

  const allSkipped = () => people.every(e => skips.has(e.id));

  const link = SH.tvLink({ label: 'pingpong-input', onMessage: (id, d) => fromPhone(id, d) });

  const relay = (end, payload) => send({ type: 'RTC_SIGNAL', toPlayerId: end.id, signal: { ppOut: payload } });
  function tell(end, payload) {
    if (!end.bot && !link.send(end.id, payload)) relay(end, payload);
  }
  /** The direct line may lose something. What a phone goes on showing takes the way that does not. */
  function sure(end, payload) { if (!end.bot) relay(end, payload); }
  const tellStep = end => sure(end, { type: 'step', step: replaying ? 'replay' : step });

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
    const gone = step === 'play' && !done ? people.find(e => e.away) || null : null;
    if (gone === absent) return;
    absent = gone;
    if (gone) awayWords();
    else { for (const e of ends) say(e, ''); if (match.phase === 'serve') ends[match.server].waits = clock; }
  }
  function awayWords() {
    const text = tr('{name}\u2019s phone is away', { name: nameOf(absent.id) });
    for (const e of ends) { say(e, text); if (e !== absent) sure(e, { type: 'tip', text }); }
  }

  // --- Words. One thing at a time: note and tip share a place, and a tip comes instead of the big words.
  const say = (end, text, seconds) => { stage.board.note(end.i, text, seconds); end.sayUntil = seconds ? clock + seconds : 0; };
  const shout = (end, text, detail, color, seconds) => stage.board.shout(end.i, text, detail, color, seconds);
  function tip(end, off, seconds) {
    const far = Math.abs(off) > 0.12;
    stage.board.tip(end.i, tr(off < 0 ? (far ? 'Too early' : 'A bit early') : (far ? 'Too late' : 'A bit late')), off, seconds);
    end.sayUntil = clock + seconds;
    end.timing = { off, until: clock + seconds };
  }

  function badge() {
    const { board } = stage, [a, b] = ends.map(scoreOf), playing = last.phase === 'playing' && step === 'play';
    ends.forEach(e => board.score(e.i, scoreOf(e)));
    const server = ends.findIndex(e => e.id === last.serverId);
    board.serving(playing && server >= 0 ? server : null);
    board.matchPoint(playing && Math.max(a, b) >= 10 && a !== b ? (a > b ? 0 : 1) : null);
  }

  // --- The warm-up: a flight over the place, then a ball to each side of the racket, then 3, 2, 1
  function beginMatch() {
    step = 'play';
    startAt = null;
    stage.cut();
    pic.on[0] = pic.on[1] = false;
    stage.board.count(0);
    stage.board.low(false);
    audio.count(true);
    for (const e of ends) { say(e, ''); stage.board.tip(e.i, ''); sure(e, { type: 'step', step: 'play' }); shout(e, tr('Play!'), started() ? '' : tr('First to 11'), SUN); }
    nextServe = clock + 0.9;
    badge();
  }

  function warmup() {
    const ready = aimedAt !== null, learned = people.every(e => e.play.learned) || started();
    if (startAt === null && (ready ? learned || clock - aimedAt > LEARN_S : clock > WAIT_S)) startAt = clock + (started() ? 1 : 3.4);
    for (const e of people) {
      if (e.sayUntil > clock) continue;
      const other = ends[1 - e.i], asked = !other.bot && skips.size;
      say(e, !e.aimed ? tr(HOLD) : startAt !== null ? '' : asked ? tr(skips.has(e.id) ? 'Waiting for {name}' : '{name} is ready. Press Skip to start', { name: nameOf(other.id) })
        : e.play.learned ? tr(other.aimed ? '{name} is still warming up' : 'Waiting for {name}', { name: nameOf(other.id) }) : tr(e.touch && e.play.lesson ? TOUCH.lesson : LESSON[e.play.lesson] || ''));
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
    const { play } = end, b = play.ball, s = end.i === 0 ? 1 : -1, alone = people.length === 1;
    if (end.aimed && !flying) for (const e of play.step(dt, pose)) {
      if (e.type === 'tap' || e.type === 'hit') {
        if (!e.again) { strike(end, e, { x: b.x * s, y: b.y, z: b.z * s }); tell(end, phoneHit(e)); }
        if (e.type !== 'hit') continue;
        if (e.wing && play.lesson && e.wing !== play.lesson) say(end, tr(e.wing === 'fh' ? 'That was the glass side' : 'That was the back'), 1.3); else praise(end, e);
      } else if (e.type === 'table') { stage.fx.bounce(e.x * s, e.z * s, SIDES[end.i], b.spin); audio.table({ x: e.x * s, z: e.z * s, pace: Math.hypot(b.vx, b.vz) }); } else if (e.type === 'missed') {
        tell(end, { type: 'rest' });
        if (e.off !== null) tip(end, e.off, 1.6);
      }
    }
    const on = play.phase !== 'wait', at = pic.balls[end.i];
    at.x = b.x * s; at.y = b.y; at.z = b.z * s; at.spin = b.spin;
    pic.on[end.i] = on;
    if (alone) { pic.trail = on && play.phase !== 'jump' ? at : null; stage.arena.watch(on ? at : null); }
    hold(end, dt, play.hand, pose, on ? b : null, play.phase === 'feed' && b.vz > 0 ? b.x + b.vx * Math.max(0, 1.5 - b.z) / b.vz : null);
  }

  // --- The course of the match
  function serveNext() {
    if (nextServe === null || clock < nextServe || report || last.phase !== 'playing') return;
    const i = Math.max(0, ends.findIndex(e => e.id === last.serverId)), [a, b] = ends.map(scoreOf);
    // The computer waits until a replay is over. A person need not: a toss ends it.
    if (replaying && ends[i].bot) return;
    nextServe = null;
    hitter = null;
    match.serve(i, [a - b, b - a]);
    stage.show.rallyStarts();
    stage.board.rally(0);
    audio.rally(0);
    for (const e of ends) { e.mood = 'ready'; e.swung = null; if (!replaying) tellStep(e); }
    ends[i].serves += 1;
    badge();
    if (replaying) wordsDue = true; else serveWords();
  }

  function serveWords() {
    wordsDue = false;
    if (match.phase !== 'serve') return;
    const [a, b] = ends.map(scoreOf), point = Math.max(a, b) >= 10, server = ends[match.server];
    for (const e of ends) {
      if (point && a !== b) shout(e, tr('Match point'), nameOf(ends[a > b ? 0 : 1].id), SUN);
      else if (point) shout(e, tr('Deuce'), tr('Two points ahead wins'), SUN);
      // Said twice, and again to somebody who waits: after that the yellow mark is enough.
      say(e, e === server && !e.bot ? (!e.aimed ? tr(HOLD) : e.serves <= 2 ? serveHow(e) : '') : '');
      if (e.advice) { sure(e, { type: 'tip', text: e.advice }); e.advice = ''; }
    }
    if (point) audio.call(a === b ? 'Deuce' : 'Match point');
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
    send({ type: 'RTC_SIGNAL', toPlayerId: to.id, signal: { ppPoint: { winnerId: report.winnerId, serial: report.serial } } });
  }

  function pointWon(e) {
    const won = ends[e.winner], lost = ends[1 - e.winner], a = scoreOf(won) + 1, final = a >= 11 && a - scoreOf(lost) >= 2;
    report = { winnerId: won.id, serial: (last.pointSerial || 0) + 1, tries: 0, next: final ? clock + FINAL_S : 0 };
    const who = rival && rival.name, chat = rival && !final && Math.random() < 0.3 ? rivals.line(rival, e.rally >= 12 ? 'rally' : won.bot ? 'point' : 'lost') : '';
    const detail = e.rally >= 12 ? tr('What a rally! {n} shots', { n: e.rally }) : lost.bot && SLIPS[e.slip] ? tr(SLIPS[e.slip], { name: who }) : chat ? `${who}: ${tr(chat)}` : '';
    for (const x of ends) say(x, '');
    shout(won, tr(e.why === 'ace' ? 'Ace!##pingpong' : 'Point!'), detail, GOOD);
    // Lost on timing: by how much says more than any big word.
    const off = lost.swung && e.why !== 'net' && e.why !== 'out' && e.why !== 'fault' ? lost.swung.off : null;
    if (off !== null && Math.abs(off) > IN_TIME_S) {
      tip(lost, off, 1.6);
      lost.advice = tr(off < 0 ? 'Wait a little longer before you swing' : 'Swing a little sooner');
    } else shout(lost, tr(LOST[e.why] || 'Missed it'), lost.bot ? '' : detail, BAD);
    won.mood = 'win';
    lost.mood = 'lose';
    for (const end of ends) tell(end, { type: 'point', won: end === won, why: e.why });
    stage.fx.point(won.i);
    stage.arena.cheer(Math.min(1, 0.45 + e.rally * 0.05));
    audio.crowd(Math.min(1, 0.3 + e.rally * 0.05));
    if (rival) audio.point(!won.bot);
    if (e.why === 'ace') audio.call('Ace!');
    if (final) { slow = 1.1; over = won; nextServe = null; } else stage.show.rallyEnds(e.winner, e.rally);
  }

  const phoneHit = e => ({ type: 'hit', kind: e.kind, wing: e.wing, power: e.power, spin: e.spin, clean: e.clean, x: e.x, y: e.y });

  /** A hit as it is seen and heard, in the match, the warm-up and, softly, in a replay. */
  function strike(end, e, at, again) {
    stage.fx.hit(at, e);
    power = e.power;
    audio.hit({ ...e, x: at.x, phone: !end.bot && !again, power: again ? e.power * 0.4 : e.power });
    if (e.kind === 'smash' && !again) { stage.arena.cheer(0.4); end.punch = 1; }
  }

  function praise(end, e) {
    const name = (SHOTS[e.wing] || SHOTS.none)[e.kind];
    if (!name) { say(end, ''); return; }
    const shot = tr(name);
    say(end, e.clean > 0.9 && e.rally !== 0 ? tr('Perfect! {shot}', { shot }) : `${shot} ${Math.round(e.pace * 3.6)} km/h`, 1.1);
  }

  function hitSeen(e) {
    const end = ends[e.by], off = end.swung && end.swung.off;
    if (!e.again) {
      hitter = e.by;
      ends[1 - e.by].swung = null;
      if (end.bot) end.stance.struck();
      strike(end, e, match.ball);
      tell(end, phoneHit(e));
      const n = match.rally;
      stage.board.rally(n);
      audio.rally(n);
      if (n >= 5) for (const x of people) tell(x, { type: 'rally', n });
      if (n >= 8) stage.arena.cheer(Math.min(0.25, 0.08 + n * 0.01));
    }
    if (e.kind === 'edge' && off && Math.abs(off) > IN_TIME_S) tip(end, off, 1.1);
    else if (e.kind === 'edge') say(end, tr('Off the edge'), 1.1); else praise(end, e);
  }

  function played(e) {
    const b = match.ball, quiet = replaying;                 // what is left of the last point under a replay
    if (e.type === 'hit') hitSeen(e);
    else if (e.type === 'toss') { audio.toss(); if (ends[e.by].serves <= 2) say(ends[e.by], tr(ends[e.by].touch ? 'Swipe!' : 'Swing!')); else say(ends[e.by], ''); } else if (e.type === 'dropped') say(ends[e.by], serveHow(ends[e.by]));
    else if (e.type === 'point') pointWon(e);
    else if (e.type === 'ready') { nextServe = clock + 0.25; for (const end of ends) tell(end, { type: 'rest' }); } else if (quiet) return;
    else if (e.type === 'table') { stage.fx.bounce(e.x, e.z, e.live ? SIDES[1 - e.side] : DEAD, b.spin); audio.table({ x: e.x, z: e.z, pace: Math.hypot(b.vx, b.vz) }); } else if (e.type === 'cord') { stage.fx.net(b.x, b.y); audio.cord(); } else if (e.type === 'net') {
      stage.fx.net(b.x, b.y);
      audio.net();
      if (match.phase === 'rally' && hitter !== null) tell(ends[hitter], { type: 'net' });
    } else if (e.type === 'floor') audio.floor({ x: e.x });
  }

  /** Where the ball of the match will be met by this end, or null when it is not on its way there. */
  function comingTo(end) {
    const meet = match.phase === 'rally' && match.ball.vz * (end.i === 0 ? 1 : -1) > 0 ? match.meeting() : null;
    return meet ? meet.x : null;
  }

  /** ball: where it is, and x: where it will be met if it is on its way, both seen from this end. */
  function hold(end, dt, hand, pose, ball, x) {
    const s = end.stance, r = pic.rackets[end.i], far = ball ? Math.hypot(ball.x - hand.blade[0], ball.y - hand.blade[1], ball.z - hand.blade[2]) : 9;
    s.step(dt, pose, hand, x, far);
    for (let k = 0; k < 3; k++) r.at[k] = s.at[k];
    r.q = s.q;
    r.side = s.side;
    r.twist = s.twist;
    r.blade = hand.blade[0];
    r.body = end.body += (hand.blade[0] * 0.8 + s.stand - end.body) * (1 - Math.exp(-dt * 7));
    // The eye leans a little with the racket: enough to feel the room, too little to lose the ball. With where it glides,
    // not with a person's own arm: an eye that goes along would take back a third of what the racket does on the picture.
    end.look += (hand.body + clamp((end.bot ? hand.blade[0] : hand.reach()) - hand.home.x, -0.5, 0.5) * 0.34 - end.look) * (1 - Math.exp(-dt * 4));
  }

  function rally(dt, poses) {
    serveNext();
    sendReport();
    const server = ends[match.server];
    if (match.phase === 'serve' && !server.bot && !replaying && !absent && clock > server.waits) { server.waits = Infinity; say(server, server.aimed ? serveHow(server) : tr(HOLD)); }
    for (const e of match.step(dt, poses)) { stage.show.mark(e); played(e); }
    const b = match.ball, on = match.phase !== 'idle' && !done, at = pic.balls[0];
    at.x = b.x; at.y = b.y; at.z = b.z; at.spin = b.spin;
    pic.on[0] = seen.shown = on;
    pic.trail = on && (match.phase === 'rally' || match.phase === 'point') ? at : null;
    for (const end of ends) {
      const s = end.i === 0 ? 1 : -1, e = match.ends[end.i];
      hold(end, dt, e.hand, end.bot ? e : poses[end.i], on ? { x: b.x * s, y: b.y, z: b.z * s } : null, comingTo(end));
    }
    stage.show.record(dt, seen);
  }

  // --- The replay writes its own picture over the match's
  function film(s) {
    const at = pic.balls[0];
    // Between two shots the picture jumps; within one it never does.
    if (filmed === null || s.now < filmed || s.now - filmed > 0.1) jumped = true;
    filmed = s.now;
    at.x = s.ball.x; at.y = s.ball.y; at.z = s.ball.z; at.spin = s.ball.spin;
    pic.on[0] = s.shown;
    pic.trail = s.shown ? at : null;
    pic.dt = s.dt;
    s.rackets.forEach((from, i) => {
      const r = pic.rackets[i];
      for (let k = 0; k < 3; k++) r.at[k] = from.at[k];
      r.q = from.q;
      r.side = turn(from.q, [0, 0, 1])[2] < 0 ? 'fh' : 'bh';       // the glass looks at the table
      r.body = from.body;
      r.twist = from.twist;
      r.blade = from.at[0];
    });
    for (const e of s.marks) {
      if (e.type === 'hit') strike(ends[e.by], e, at, true);
      else if (e.type === 'table') stage.fx.bounce(e.x, e.z, e.live ? SIDES[1 - e.side] : DEAD, at.spin);
      else if (e.type === 'net' || e.type === 'cord') stage.fx.net(at.x, at.y);
    }
  }

  function replay(dt) {
    const { show, board, cameras } = stage;
    if (!replaying) {
      if (!show.wantsReplay() || report || last.phase !== 'playing') return;
      replaying = true;
      replayAt = clock;
      filmed = null;
      for (const e of ends) {
        e.cut = e.timing && e.timing.until > clock ? e.timing.off : null;
        say(e, ''); board.tip(e.i, ''); shout(e, ''); tellStep(e);
      }
    }
    const was = filmed;
    replaying = show.replay(dt, film, cameras);
    if (was !== null && filmed === was) { filmed = null; jumped = true; }             // back in the match
    if (replaying) return;
    for (const e of ends) tellStep(e);
    if (nextServe !== null) nextServe = Math.max(nextServe, clock + 0.3);
    if (wordsDue) serveWords(); else if (absent) awayWords();
    // Why the point was lost, once more: the replay came before it could be read.
    if (match.phase !== 'toss' && match.phase !== 'rally') for (const e of ends) if (e.cut !== null) tip(e, e.cut, 1.6);
  }

  function frame(real) {
    clock += real;
    let dt = real;
    if (slow > 0) { slow -= real; dt *= 0.32; }
    const now = wall();
    watchPhones(now);
    const poses = ends.map(e => { const s = e.follow.at(now); return s ? { q: s.q, p: s.p, v: s.v, live: e.follow.fresh(now), away: e.away } : e.away ? GONE : STILL; });
    const { show, cameras, arena, fx } = stage;
    pic.dt = dt;
    pic.trail = null;
    if (step === 'warmup' && !flying) warmup();
    if (step === 'warmup') {
      for (const end of ends) if (!end.bot) practise(end, dt, poses[end.i]);
      const bot = ends.find(e => e.bot);
      if (bot) { match.step(dt, poses); hold(bot, dt, match.ends[bot.i].hand, match.ends[bot.i], null, null); }
    } else rally(dt, poses);

    for (const e of people) { e.punch = Math.max(0, e.punch - dt * 3); stage.eye(e.i, e.look, e.punch); }
    if (flying) { flying = show.intro(real, cameras); if (!flying) stage.board.low(false); }
    else if (over) { if (show.ending(real, over.i, cameras)) fx.point(over.i); } else if (step === 'play') replay(real);
    if (jumped) { jumped = false; stage.cut(); }

    for (const i of [0, 1]) stage.ball(i, pic.balls[i], pic.on[i]);
    for (const end of ends) {
      const own = step === 'play' ? 0 : end.i, r = pic.rackets[end.i];
      stage.racket(end.i, pic.dt, r, pic.on[own] ? pic.balls[own] : null);
      stage.figure(end.i, pic.dt, r, filmed !== null ? 'ready' : end.mood);
    }
    if (step === 'play') arena.watch(pic.trail);
    fx.trail(!!pic.trail, pic.trail, pic.trail ? pic.trail.spin : 0, power);
    fx.update(pic.dt);
    arena.update(dt);
    stage.board.update(real);
    stage.render();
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
    nextServe = report = absent = null;
    wordsDue = false;
    if (replaying) { replaying = false; filmed = null; jumped = true; }
    match.phase = 'idle';                                    // after a surrender the point was still being played
    const gone = last.surrenderedBy || last.leftBy, score = `${scoreOf(won)} \u2013 ${scoreOf(ends[1 - won.i])}`;
    const detail = gone ? tr(last.surrenderedBy ? '{name} gave up at {score}' : '{name} left at {score}', { name: nameOf(gone), score }) : score;
    badge();
    for (const e of ends) {
      e.mood = e === won ? 'win' : 'lose';
      say(e, '');
      stage.board.tip(e.i, '');
      shout(e, e === won ? tr('You win!') : tr('{name} wins!', { name: nameOf(won.id) }), detail, SUN, 600);
    }
    stage.board.low(true);
    stage.arena.cheer(3);
    audio.crowd(1);
    audio.win(!won.bot);
  }

  /** Everything but the picture: phones can get ready while the TV builds it. */
  function prepare(box) {
    rival = last.players.some(isBot) ? rivals.pick(last.rival) : null;
    byId = {};
    ends = last.players.slice(0, 2).map((id, i) => byId[id] = { id, i, name: nameOf(id), bot: isBot(id), touch: false, online: true, away: false, timing: null, cut: null, aimed: isBot(id), follow: createFollower(), play: createPractice({ gravity: rivals.levelOf(last.level).gravity }), stance: createStance({ bot: isBot(id), half: !last.players.slice(0, 2).some(isBot) }), mood: 'ready', sayUntil: 0, look: 0, punch: 0, body: 0, serves: started() ? 2 : 0, waits: Infinity, swung: null, advice: '' });
    people = ends.filter(e => !e.bot);
    match = createMatch({ bots: ends.map(e => e.bot), level: last.level, rivals: ends.map(e => (e.bot ? rival : null)) });
    stage = createStage(box, {
      place: last.place, seats: people.map(e => e.i),
      players: ends.map(e => ({ id: e.id, name: nameOf(e.id), avatar: e.bot ? rival.avatar : (state.playerAvatars || {})[e.id] || '\u{1F3D3}', robot: e.bot ? rival.avatarOf : null, color: SIDES[e.i] })),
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
    if (!fresh || !content || content.querySelector('.pp-tv')) return;
    content.innerHTML = `<div class="pp-tv"><div id="ppStage" class="pp-stage"></div></div>`;
    const box = document.getElementById('ppStage'), loading = SH.cardLoader(box.parentNode, { title: HOLD, text: trKey('Setting up the table') });
    prepare(box);
    const mine = stage;
    SH.loadThree().then(async THREE => {
      if (stage !== mine || !await mine.build(THREE) || stage !== mine) return;
      mine.built = true;
      loading.done();
      audio.setMuted(muted);
      audio.place(mine.arena.ambience);
      badge();
      if (last.phase === 'finished') finish();
      else if (allSkipped()) beginMatch();
      else if (!started()) {
        flying = true;
        mine.board.low(true);
        for (const e of people) { const other = ends[1 - e.i]; shout(e, other.bot ? rival.name : tr('vs {name}', { name: nameOf(other.id) }), other.bot ? tr(rival.about) : tr('First to 11'), '#fff', 2.3); }
      }
      window.__pong = { stage, match, info: () => ({ step, clock, replaying, flying }) };      // for measuring on the TV
      startLoop();
    }).catch(err => {
      if (stage !== mine) return;
      console.error('[pingpong]', err);
      loading.fail(trKey('The table could not be loaded. Go back to the lobby and start again.'));
    });
  }

  function leave() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    link.close();
    wait?.close();
    audio.stop();
    stage?.close();
    window.__pong = null;
    last = stage = match = wait = rival = report = startAt = aimedAt = nextServe = hitter = over = filmed = absent = null;
    ends = [];
    people = [];
    byId = {};
    skips = new Set();
    step = 'warmup';
    clock = slow = power = 0;
    counted = 9;
    flying = replaying = wordsDue = jumped = done = false;
    pic.on[0] = pic.on[1] = false;
  }

  SH.registerGame('pingpong', {
    figures: '3d',
    render,
    onLeave: leave,
    onMute(m) { muted = m; audio.setMuted(m); },
    onRtcSignal(msg) {
      const id = msg.fromPlayerId, sig = msg.signal;
      if (!id || !sig || (sig.getReady && !wait) || wait?.signal(id, sig)) return;
      if (sig.rtcHello && byId[id]) tellStep(byId[id]);
      if (sig.ppIn) fromPhone(id, { ...sig.ppIn, iid: sig.iid }, true);
      else link.signal(id, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const { players = [], scores = {}, rival: who } = { ...last, ...msg }, ids = players.slice().sort((a, b) => scores[b] - scores[a]);
      // The seat is the platform's, the character the game's own.
      return { entries: ids.map((id, i) => ({ id, name: isBot(id) ? rivals.pick(who || id).name : names[id] || nameOf(id), valueText: String(scores[id]), rank: i + 1 })), roundLabel: tr('First to 11') };
    },
  });
})();
