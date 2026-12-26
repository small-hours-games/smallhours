// Small Hours Tennis: the show round the match. A flight over the place into each player's own view, a
// slow-motion replay of the best points, a short pause with the score between games, and an ending round the
// winner with a cup. The film itself is in show-film.js, the wipe, the signs and the cup in show-props.js.
//
//   const show = SH_TENNIS_SHOW.createShow(THREE, { scene, views, names, colors, faces, place });
//     views            how many people look, or which end each view belongs to, such as [1]
//     names, colors, faces (picture addresses)   per end; place: words for the card of the flight, may be ''
//   In a match, every frame, after match.step():
//     for each event e:  show.mark(e)               the match's own events, before record()
//     show.record(dt, state)     state: { ball: { x, y, z, spin }, shown, players: [{ x, z, pose, mood, side }, ..] },
//                                all on the court, just as the players' update() gets it
//   show.rallyStarts()           with match.serve(), also under a replay: a toss or a hit then ends whatever runs
//   show.rallyEnds(winner, length, { why, game })    with the point; game: it was the last one of a game. Not
//                                for the last point of the match (there the ending comes). Go on recording
//   show.wantsReplay()           true from 0.9 s after a point worth it, until the next rally starts
//   show.replay(dt, apply, cameras) -> false when over
//   show.wantsPause()            true from 1.2 s after the last point of a game, until the next rally starts
//   show.pause(dt, { title: 'Game, Mia', games: [2, 1], winner: 0 }, cameras) -> false when over: 2 s from the side of the court
//   show.intro(dt, cameras) -> false when over
//   show.ending(dt, winner, cameras, apply) -> true in the frames when confetti should go up. It goes on until the
//                                game is left. apply puts the winner next to the cup
//   show.skip()                  ends the flight, the replay or the pause at once
//
//   apply(state): state.players[i] is ready for that player's update(state.dt, ..): x, z, pose, swing, ballAt, mood,
//   side. Also ball, shown, dt (how much of the match passed), speed (1 is the real one), marks: the events of this
//   frame, for effects and soft sounds. cut: call both players' cut() first. jump: first end the ball's trail and all effects, fx.update(2).
//   prime: only the players' update() is needed, nothing else: they get into their run before they are seen.
//   show.jumped()  true once when the picture is back in the match: cut() and end the trail there too.
//   The object is used again, so do not keep it. A player's update() remembers: while show.wide() is true and an
//   apply() comes, do not call it for the match too, or the two stop each other's strokes.
//
// All of it comes AFTER the frame has put everything, cameras too, where the match wants it, and moves them only
// for this picture: when it is over there is nothing to put back. In a split screen replay, pause and ending are
// ONE wide picture over both halves, so the line between them should not be drawn while show.wide() is true.
//
// Nothing here may make anybody dizzy: the horizon stays level, a camera moves slowly or not at all, and from one
// place to another there is a cut, the first and last behind a wipe, never a fast ride.
(function () {
  'use strict';

  const EVERY = 4, SETTLE_S = 0.9, PAUSE_AFTER_S = 1.2;
  const SHUT_S = 0.24, OPEN_S = 0.26, PAUSE_S = 1.5, FLIGHT_S = 3.6, LAST_S = 1.2;
  const PRIME = 7, PRIME_S = 0.045;
  const PODIUM = 7.2;                                   // how far behind the net the winner stands
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
  const sign = end => (end === 1 ? -1 : 1);

  function createShow(THREE, { views = 1, scene, names = ['', ''], colors, faces, place = '' } = {}) {
    const seats = Array.isArray(views) ? views : Array.from({ length: views }, (_, i) => i);
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const film = window.SH_TENNIS_FILM.createFilm(), props = window.SH_TENNIS_SHOW_PROPS.createProps(THREE, { scene, names, colors, faces });
    let since = EVERY - 1, wanted = false, paused = false, endedAt = 0;
    let mode = null, stage = '', clockIn = 0, waves = 0, flown = calm;

    // --- Cameras
    const eye = new THREE.Vector3(), at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Matrix4(), look = new THREE.Quaternion(), home = new THREE.Quaternion(), back = new THREE.Quaternion(), start = new THREE.Vector3();
    const kept = seats.map(() => ({ fov: 45, aspect: 1, wide: 0, taken: false }));
    let lent = null, returned = false;
    function take(cameras) {
      lent = cameras;
      props.over(cameras, true);
      cameras.forEach((c, i) => { const k = kept[i]; if (!k.taken) { k.taken = true; k.fov = c.fov; k.aspect = c.aspect; k.wide = 0; } });
    }
    function giveBack() {
      if (lent) lent.forEach((c, i) => {
        const k = kept[i];
        if (!k.taken) return;
        k.taken = false;
        if (c.view) c.view.enabled = false;
        c.fov = k.fov;
        c.aspect = k.aspect;
        c.updateProjectionMatrix();
      });
      if (lent) returned = true;
      lent = null;
    }
    /** A camera may hang on something that is turned round. */
    function put(c) {
      if (c.parent) {
        c.parent.updateWorldMatrix(true, false);
        c.position.copy(c.parent.worldToLocal(start.copy(eye)));
        c.quaternion.copy(c.parent.getWorldQuaternion(back).invert().multiply(look));
      } else { c.position.copy(eye); c.quaternion.copy(look); }
    }
    /** From eye to at with every camera: side by side they make one picture. */
    function shoot(cameras, fov) {
      const n = cameras.length;
      look.setFromRotationMatrix(turn.lookAt(eye, at, up));
      cameras.forEach((c, i) => {
        const k = kept[i];
        if (k.wide && c.aspect !== k.wide) k.aspect = c.aspect;        // the window has a new size
        put(c);
        c.fov = fov;
        if (n > 1) c.setViewOffset(n * 1000, 1000 / k.aspect, i * 1000, 0, 1000, 1000 / k.aspect); else c.updateProjectionMatrix();
        k.wide = c.aspect;
      });
    }

    // --- Where a shot is seen from: a few good places, and the one that shows the most
    const place3 = () => ({ from: new THREE.Vector3(), to: new THREE.Vector3(), slide: new THREE.Vector3(), fov: 40 });
    const sets = [place3(), place3()], tries = Array.from({ length: 10 }, place3), dir = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3();
    /** 0..1: is this point in the picture? */
    function inside(p, x, y, z, edge = 0.94) {
      const half = Math.tan(p.fov * Math.PI / 360);
      dir.subVectors(p.to, p.from).normalize();
      side.crossVectors(dir, up).normalize();
      v.set(x, y, z).sub(p.from);
      const d = v.dot(dir), high = v.y - dir.y * d;
      if (d < 0.8) return 0;
      return clamp((edge - Math.max(Math.abs(v.dot(side)) / d / half / 1.7, Math.abs(high) / Math.sqrt(1 - dir.y * dir.y) / d / half)) / 0.12, 0, 1);
    }
    /** How well one sees the ball and the player from there, over the whole shot. */
    function rate(p, s) {
      let points = 0, count = 0;
      for (let t = s.from; t <= s.to; t += (s.to - s.from) / 14) {
        const st = film.peek(t), near = clamp(1.5 - Math.abs(t - s.slowAt) * 3, 0.35, 1.5), pl = st.players[s.by];
        // Is a player between the eye and the ball?
        let free = 1;
        for (const o of st.players) {
          const bx = st.ball.x - p.from.x, bz = st.ball.z - p.from.z, l = bx * bx + bz * bz || 1, k = clamp(((o.x - p.from.x) * bx + (o.z - p.from.z) * bz) / l, 0, 1);
          if (k > 0.05 && k < 0.97 && Math.hypot(p.from.x + bx * k - o.x, p.from.z + bz * k - o.z) < 0.5) free = 0.2;
          points -= clamp(3.9 - Math.hypot(o.x - p.from.x, o.z - p.from.z), 0, 1);       // a back that fills the picture
        }
        points += near * (inside(p, st.ball.x, st.ball.y, st.ball.z) * free * 1.4 + inside(p, pl.x, 0.15, pl.z, 1) * 0.5 + inside(p, pl.x, 1.75, pl.z, 1) * 0.6);
        count += near * 2.5;
      }
      return points / count;
    }
    function findPlace(k, s, across) {
      const set = sets[k], z = sign(s.by), b = s.at, st = film.peek(s.slowAt), px = st.players[s.by].x, pz = st.players[s.by].z;
      let best = -9, n = 0;
      for (const e of [1, -1]) for (const far of s.kind === 'stroke' ? [0, 1, 2] : [0, 1, 2, 3]) {
        const t = tries[n++ % tries.length];
        if (s.kind === 'stroke') {
          // From the front, a little to one side: the face, the whole swing, and the ball coming out of it
          const high = b.y > 1.9, d = 3.7 + far * 0.7 + (high ? 0.8 : 0), out = 2.1 + far * 0.35;
          t.from.set(px + e * out, high ? 1.15 : 1.35, z * Math.max(1.3, pz * z - d));
          t.to.set(mix(px, b.x, 0.6), high ? 1.6 : 1.05, pz);
          t.slide.set(-e * 0.3, 0, z * 0.25);
          t.fov = 40;
        } else if (s.kind === 'bounce') {
          // Low behind the spot, beside the line: the ball comes up at us, the player runs for it
          const d = 4.4 + (far & 1) * 1.6;
          t.from.set(clamp(b.x + e * (1.5 + (far >> 1) * 1.6), -7, 7), 1.6 + (far & 1) * 0.6, z * Math.min(18.4, Math.max(b.z * z, pz * z) + d));
          t.to.set(mix(b.x, px, 0.42), 0.75, mix(b.z, pz, 0.3) - z * 1.2);
          t.slide.set(-e * 0.25, 0.04, -z * 0.35);
          t.fov = 46;
        } else {
          // Over the net: the ball in it, and behind it the one who hit it
          t.from.set(clamp(b.x + e * (1.7 + (far >> 1) * 1.4), -5.6, 5.6), 1.75 + (far & 1) * 0.5, -z * (4 + (far & 1) * 1.4));
          t.to.set(mix(b.x, px, 0.4), 0.85, z * 1.4);
          t.slide.set(-e * 0.3, 0, z * 0.25);
          t.fov = 40;
        }
        // A cut that stays on one side of the court keeps left and right where they were.
        const value = rate(t, s) - (Math.sign(t.from.x) !== across && across ? 0.07 : 0) - (Math.hypot(t.from.x + 6.5, t.from.z) < 1.6 || Math.hypot(Math.abs(t.from.x) - 5.6, t.from.z) < 1.2 ? 0.5 : 0);
        if (value > best) { best = value; set.from.copy(t.from); set.to.copy(t.to); set.slide.copy(t.slide); set.fov = t.fov; }
      }
      // Nothing to see once the ball has left the picture
      let gone = 0;
      for (let t = s.to; t > s.slowAt + 0.12; t -= 0.03) { const { ball: q } = film.peek(t); if (inside(set, q.x, q.y, q.z) > 0) break; gone = t; }
      if (gone) s.to = gone + 0.05;
      return set.from.x < 0 ? -1 : 1;
    }

    // --- Replay
    let shots = [], shot = 0, shown = 0, t = 0, was = 0, jump = false;
    const seen = film.state;
    /** Lets the players run into the picture: what they do depends on what they did before. */
    function prime(apply) {
      seen.prime = true;
      for (let k = PRIME; k > 0; k--) {
        const st = film.read(t - k * PRIME_S);
        st.dt = PRIME_S; st.cut = k === PRIME; st.jump = false; st.speed = 1; st.marks.length = 0;
        apply(st);
      }
      seen.prime = seen.cut = false;
      film.seek(t);
      was = t;
      jump = true;
    }
    function begin(k, apply) {
      shot = k;
      shown = 0;
      t = shots[k].from;
      film.seek(t - PRIME * PRIME_S);
      prime(apply);
    }
    function replay(dt, apply, cameras) {
      if (mode !== 'replay') {
        if (!wanted) return false;                       // never asked for, or skipped
        stop();
        mode = 'replay';
        stage = 'shut';
        clockIn = 0;
        wanted = false;
        since = 0;
        props.over(cameras, true);
        shots = film.plan();
        shots.reduce((across, s, k) => findPlace(k, s, across), 0);
        film.pace();
      }
      clockIn += dt;
      if (stage === 'shut') {
        props.wipe(clockIn / SHUT_S / 2);
        if (clockIn < SHUT_S) return true;
        stage = 'play';
        clockIn = 0;
        take(cameras);
        begin(0, apply);
      } else if (stage === 'play') {
        // A step of the match is short here, and at the ball shorter still: the speed changes on the way.
        for (let left = dt; left > 1e-6; left -= 1 / 120) t += Math.min(left, 1 / 120) * film.speedAt(shots[shot], t);
        shown += dt;
        if (t >= shots[shot].to) {
          if (shot + 1 < shots.length) begin(shot + 1, apply); else { stage = 'open'; clockIn = 0; giveBack(); }
        }
      }
      if (stage === 'play') {
        const s = shots[shot], set = sets[shot], left = shot === shots.length - 1 ? s.long - shown : 9, k = calm ? 0.5 : shown / Math.max(0.1, s.long);
        props.wipe(left < SHUT_S ? (1 - left / SHUT_S) / 2 : clockIn < OPEN_S ? 0.5 + clockIn / OPEN_S / 2 : 0);
        props.sign(true);
        const st = film.read(t);
        st.dt = clamp(t - was, 0, 0.05);
        st.speed = film.speedAt(s, t);
        st.jump = jump;
        jump = false;
        was = t;
        apply(st);
        eye.copy(set.from).addScaledVector(set.slide, k);
        at.copy(set.to);
        shoot(cameras, set.fov);
        return true;
      }
      return opened();
    }
    /** The last piece of a wipe, over the match again. */
    function opened() {
      props.sign(false);
      props.card(0);
      props.wipe(0.5 + clockIn / OPEN_S / 2);
      if (clockIn < OPEN_S) return true;
      stop();
      return false;
    }
    function stop() {
      giveBack();
      mode = null;
      props.sign(false);
      props.card(0);
      props.trophy.visible = false;
      props.paper(false);
      props.wipe(0);
    }

    // --- Between two games: both walk back, and the score stands still for a moment
    function pause(dt, info, cameras) {
      if (mode !== 'pause') {
        if (!paused) return false;
        stop();
        mode = 'pause';
        stage = 'shut';
        clockIn = 0;
        paused = wanted = false;
        props.over(cameras, true);
        props.paint({ title: info.title || '', games: info.games || [0, 0] });
      }
      clockIn += dt;
      if (stage === 'shut') {
        props.wipe(clockIn / SHUT_S / 2);
        if (clockIn < SHUT_S) return true;
        stage = 'play';
        clockIn = 0;
        take(cameras);
      } else if (stage === 'play' && clockIn >= PAUSE_S) { stage = 'open'; clockIn = 0; giveBack(); }
      if (stage !== 'play') return opened();
      const left = PAUSE_S - clockIn, k = calm ? 0.5 : clockIn / PAUSE_S;
      props.wipe(left < SHUT_S ? (1 - left / SHUT_S) / 2 : clockIn < OPEN_S ? 0.5 + clockIn / OPEN_S / 2 : 0);
      props.card(calm ? 1 : smooth(0.35 + clockIn / 0.5));
      // Across the net from the other corner: the one who won it, the umpire's chair and the benches
      const z = sign(info.winner);
      eye.set(8, 3.7 + 0.12 * k, z * mix(-5.4, -4.9, k));
      at.set(-1.2, 0.35, z * 4.5);
      shoot(cameras, 50);
      return true;
    }

    // --- The flight
    const from = new THREE.Vector3(), mid = new THREE.Vector3();
    /** From high behind the far corner, over the court, down to where the match is seen from. */
    function intro(dt, cameras) {
      if (flown) return false;
      if (mode !== 'intro') { stop(); mode = 'intro'; clockIn = 0; props.over(cameras, cameras.length > 1); props.paint({ title: place, games: null }); }
      clockIn += Math.min(dt, 1 / 30);                   // a slow frame while things load must not become a leap
      if (clockIn >= FLIGHT_S) { flown = true; stop(); return false; }
      const u = clockIn / FLIGHT_S, k = u * u * (3 - 2 * u), l = 1 - k;
      cameras.forEach((c, i) => {
        const z = sign(seats[i]), s = i ? -z : z;
        c.updateWorldMatrix(true, false);
        from.setFromMatrixPosition(c.matrixWorld);
        c.getWorldQuaternion(home);                      // it moves a little with its player meanwhile
        eye.set(s * 8, 9.5, z * 7).multiplyScalar(l * l).addScaledVector(mid.set(s * 6.5, 8, z * 18), 2 * k * l).addScaledVector(from, k * k);
        at.set(0, 0.6, z * mix(-7, -4, k));
        look.setFromRotationMatrix(turn.lookAt(eye, at, up)).slerp(home, k * k);
        put(c);
      });
      props.card(Math.min(smooth(clockIn / 0.5), smooth((FLIGHT_S - 0.7 - clockIn) / 0.5)));
      return true;
    }

    // --- The end: round the winner, slowly, for as long as the picture stays
    const last = { ball: { x: 0, y: -5, z: 0, spin: 0 }, shown: false, players: [0, 1].map(() => ({ x: 0, z: 0, pose: null, swing: null, ballAt: null, mood: '', side: '' })), marks: [], now: 0, dt: 0, speed: 1, prime: false, cut: false, jump: false };
    function ending(dt, winner, cameras, apply) {
      if (mode !== 'ending') { stop(); mode = 'ending'; stage = 'wait'; clockIn = waves = 0; props.over(cameras, true); }
      clockIn += dt;
      const z = sign(winner);
      if (stage === 'wait') {
        props.wipe((clockIn - LAST_S) / SHUT_S / 2);
        if (clockIn < LAST_S + SHUT_S) return false;
        stage = 'round';
        clockIn = 0;
        take(cameras);
        last.jump = last.cut = true;
        props.trophy.position.set(-z * 1.4, 0, z * (PODIUM - 0.35));           // on the side of the free arm, clear of a wide one
      }
      props.wipe(clockIn < OPEN_S ? 0.5 + clockIn / OPEN_S / 2 : 0);
      if (apply) {
        last.dt = dt;
        last.now += dt;
        last.players.forEach((p, i) => { p.x = i === winner ? 0 : -z * 1.6; p.z = i === winner ? z * PODIUM : -z * 12.2; p.mood = i === winner ? 'win' : 'lose'; });
        apply(last);
        last.jump = last.cut = false;
      }
      const grow = clamp((clockIn - 0.5) / 0.5, 0, 1), near = calm ? 1 : smooth(clockIn / 6);
      props.paper(clockIn + 6, 0, z * PODIUM);                   // it is falling already when the picture opens
      props.trophy.visible = clockIn > 0.5;
      props.trophy.scale.setScalar(Math.max(0.001, grow * (1 + Math.sin(grow * Math.PI) * 0.16)));
      props.trophy.rotation.y = 0.5 + clockIn * 0.35;
      const a = 0.4 * (calm ? 1 : Math.cos(clockIn * 0.24)), far = 6.4 - near * 1.3;
      eye.set(-z * (0.45 + Math.sin(a) * far), 1.75 - near * 0.25, z * (PODIUM - Math.cos(a) * far));
      at.set(z * 0.18, 1.24, z * PODIUM);                 // the raised racket stays clear of the score in the corner
      shoot(cameras, 42);
      if (clockIn < 0.2 + waves * (waves < 3 ? 1.2 : 3)) return false;
      waves += 1;
      return true;
    }

    return {
      record(dt, s) { if (mode !== 'replay' && mode !== 'ending') film.record(dt, s); },
      mark(e) {
        if (mode === 'replay' || mode === 'pause') {
          if (e.type === 'toss' || e.type === 'hit') stop();                   // somebody serves: that is what counts now
          else if (mode === 'replay') return;
        }
        film.mark(e);
      },
      rallyStarts() { film.rallyStarts(); wanted = paused = false; },
      rallyEnds(winner, length, { why = '', game = false } = {}) {
        film.rallyEnds(winner, length, why);
        since += 1;
        endedAt = film.time;
        paused = !!game;
        wanted = !game && since >= EVERY && film.worth();
      },
      wantsReplay: () => wanted && !mode && film.time - endedAt >= SETTLE_S,
      wantsPause: () => paused && !mode && film.time - endedAt >= PAUSE_AFTER_S,
      wide: () => !!lent,
      jumped() { const yes = returned; returned = false; return yes; },
      replay, pause, intro, ending,
      skip() {
        if (mode === 'ending' || !mode) return;
        if (mode === 'intro') flown = true;
        stop();
      },
    };
  }

  window.SH_TENNIS_SHOW = { createShow };
})();
