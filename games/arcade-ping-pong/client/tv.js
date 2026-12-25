// Small Hours Ping Pong on the TV: the picture and the course of a match. Each person sees the table
// from their own end (two people share the screen side by side); lib/5-match.js plays the ball.
(function () {
  'use strict';

  const { createFollower, mul, inv, turn } = window.SH_PONG_RACKET;
  const { TABLE, R } = window.SH_PONG_BALL;
  const { BLADE_UP, BLADE_R, createStance } = window.SH_PONG_HAND;
  const { createPractice } = window.SH_PONG_PRACTICE;
  const { createMatch, UPRIGHT } = window.SH_PONG_MATCH;
  const audio = window.SH_PONG_AUDIO;
  const RED = 0xe0263a, BLACK = 0x20242e, TRAIL = { fh: 0xff4256, bh: 0xf1f5ff }, SIDES = ['#fb7185', '#38bdf8'];
  const SHOTS = { topspin: 'topspin', chop: 'backspin', drive: 'drive', lob: 'lob', smash: 'smash' }, WINGS = { fh: 'Forehand', bh: 'Backhand' };
  const RULE = 'Glass side is forehand, back is backhand';
  const WARMUP_S = 7, WAIT_S = 15, RESEND_S = 1.2;
  const STILL = { q: UPRIGHT, p: [0, 0, 0], v: [0, 0, 0], live: false };

  let app = null, ends = [], byId = {}, raf = null, onResize = null, last = null;
  let match = null, stage = 'warmup', clock = 0, startAt = null, wait = null, counted = 9, report = null, slow = 0, nextServe = 0, muted = false;

  const isBot = id => String(id).startsWith('bot_');
  const persona = id => (SH.aiPersona && SH.aiPersona(id)) || {};
  const nameOf = id => (isBot(id) ? persona(id).name || 'AI' : (state.playerNames || {})[id] || (last && last.playerNames && last.playerNames[id]) || 'Player');
  const avatarOf = id => (isBot(id) ? persona(id).avatar || '\u{1F916}' : (state.playerAvatars || {})[id] || '\u{1F3D3}');
  const wall = () => performance.now() / 1000;

  // --- Phones
  /** Numbers from a phone: a list of `n` finite ones within ±max, or null. */
  function numbers(list, n, max) {
    if (!Array.isArray(list) || list.length !== n || !list.every(Number.isFinite)) return null;
    return list.map(v => Math.max(-max, Math.min(max, v)));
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
      if (d.a && !end.aimed) aimed(end);
      return;
    }
    if (!link.accept(id, d.iid)) return;
    if (d.type === 'lift') { if (stage === 'play') match.lift(end.i); } else if (d.type === 'stroke') {
      const q = turnOf(d.q), v = numbers(d.v, 3, 40);
      if (!q || !v || !Number.isFinite(d.speed)) return;
      const st = { q, v, speed: Math.max(0, Math.min(40, d.speed)), relayed: !!relayed };
      if (d.side === 'fh' || d.side === 'bh') st.side = d.side;
      end.stance.struck(st.side);
      if (stage === 'play') match.stroke(end.i, st); else end.play.stroke(st);
    }
  }

  /** The hand decides on which side the racket waits, and on which side of it the player stands. */
  function setLeft(end, left) {
    end.left = left;
    end.play.hand.setLeft(left);
    match.ends[end.i].hand.setLeft(left);
    end.stance.setLeft(left);
    freeArm(end);
  }

  /** The arm with the racket is not drawn. The figure looks at us, so its armL is on the player's right. */
  function freeArm(end) {
    end.body.armL.visible = !!end.left;
    end.body.armR.visible = !end.left;
  }

  function aimed(end) {
    end.aimed = true;
    tell(end, { type: 'step', step: stage === 'play' ? 'play' : 'warmup' });
  }

  const link = SH.tvLink({ label: 'pingpong-input', onMessage: (id, d) => fromPhone(id, d) });

  function tell(end, payload) {
    if (end.bot) return;
    if (!link.send(end.id, payload)) send({ type: 'RTC_SIGNAL', toPlayerId: end.id, signal: { ppOut: payload } });
  }

  // --- Words on the screen
  function say(end, text) {
    if (!end.note) return;
    if (end.note.textContent !== text) end.note.textContent = text;
    end.note.hidden = !text;
  }
  function shout(end, text, detail, color) {
    if (!end.call) return;
    end.call.firstChild.textContent = text;
    end.call.firstChild.style.color = color || '#fff';
    end.call.lastChild.textContent = detail || '';
    end.callUntil = clock + 1.5;
    end.call.animate([{ opacity: 0, transform: 'translate(-50%, 0) scale(0.6)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1.1)', offset: 0.6 }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)' }], { duration: 240, fill: 'forwards' });
  }

  function badge() {
    if (!app || !last) return;
    ends.forEach(end => {
      const b = app.badges[end.i];
      b.score.textContent = String(last.scores[end.id] || 0);
      b.root.dataset.serving = String(last.phase === 'playing' && stage === 'play' && last.serverId === end.id);
    });
  }

  // --- Building
  /** The glass is red and the back is black, for everybody: the colour tells which side was used. */
  function buildRacket(THREE) {
    const g = new THREE.Group(), solid = new THREE.Group();
    const add = (geo, color, y, z) => { const o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color })); o.position.set(0, y, z || 0); solid.add(o); return o; };
    const disc = (r, depth) => new THREE.CylinderGeometry(r, r, depth, 44).rotateX(Math.PI / 2).scale(1, 1.06, 1);
    add(disc(BLADE_R, 0.012), 0xe0ae70, BLADE_UP);
    add(disc(BLADE_R * 0.975, 0.007), RED, BLADE_UP, 0.0095);
    add(disc(BLADE_R * 0.975, 0.007), BLACK, BLADE_UP, -0.0095);
    add(new THREE.CapsuleGeometry(0.021, 0.13, 6, 14).scale(1.15, 1, 0.9), 0xd59a58, 0.075);
    [0x38bdf8, 0xa78bfa, 0xfb7185, 0xfacc15].forEach((c, k) => add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.014, 14).scale(1.12, 1, 0.95), c, 0.03 + k * 0.017));
    add(new THREE.CylinderGeometry(0.05, 0.022, 0.06, 20).scale(1, 1, 0.42), 0xe0ae70, 0.158);
    g.add(SH.toon.merge(THREE, solid, app.toon));
    // The ball's shadow on the rubber
    const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    shade.renderOrder = 4;
    g.add(shade);
    g.userData.shade = shade;
    return g;
  }

  /** The shadow falls straight down on a racket held flat and straight ahead on one held up. */
  function shadeRacket(end, q, at, ball, shown) {
    const shade = end.racket.userData.shade;
    shade.visible = false;
    if (!shown) return;
    const back = inv(q), b = turn(back, [ball[0] - at[0], ball[1] - at[1], ball[2] - at[2]]);
    const flat = Math.abs(turn(q, [0, 0, 1])[1]) > 0.45, side = b[2] >= 0 ? 1 : -1;
    const ray = flat ? turn(back, [0, -1, 0]) : [0, 0, -side];
    if (flat && ray[2] * side > -0.2) return;                 // the ball is under the racket
    const far = (side * 0.0135 - b[2]) / ray[2], x = b[0] + ray[0] * far, y = b[1] + ray[1] * far - BLADE_UP;
    const size = R * (1.1 + Math.min(1, far) * 1.1), room = BLADE_R * 0.97 - Math.hypot(x, y / 1.06);
    if (far < 0 || far > 1.1 || room < size * 0.35) return;
    const s = Math.min(size, room);                           // never past the edge
    shade.position.set(x, BLADE_UP + y, side * 0.0142);
    shade.scale.set(s, s, 1);
    shade.material.opacity = 0.62 * (1 - far / 1.1);
    shade.visible = true;
  }

  /**
   * A thin ribbon behind the outer half of a blade that turns fast. Its points are used round and
   * round; between two frames it follows the arc, for a TV draws few frames in a stroke.
   */
  function createSwingTrail(THREE, parent) {
    const N = 30, STEPS = 3, LIFE_S = 0.15, INNER = BLADE_UP + 0.05, OUTER = BLADE_UP + BLADE_R * 1.04;
    const pos = new Float32Array(N * 6), glow = new Float32Array(N * 2), age = new Float32Array(N).fill(9), strength = new Float32Array(N), idx = [];
    for (let i = 1; i < N; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), glowAttr = new THREE.BufferAttribute(glow, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('glow', glowAttr);
    geo.setAttribute('rim', new THREE.BufferAttribute(Float32Array.from({ length: N * 2 }, (_, i) => 1 - i % 2), 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color() }, uRim: { value: new THREE.Color() } },
      vertexShader: 'attribute float glow, rim; varying float vGlow, vRim; void main(){ vGlow = glow; vRim = rim; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor, uRim; varying float vGlow, vRim;
        void main(){ gl_FragColor = vec4(mix(uColor, uRim, smoothstep(0.8, 0.88, vRim)), vGlow);
        #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    parent.add(mesh);
    const wasQ = new THREE.Quaternion(), wasAt = new THREE.Vector3(), q = new THREE.Quaternion(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let begun = false;
    return function follow(dt, racket, side) {
      if (!begun) { begun = true; wasQ.copy(racket.quaternion); wasAt.copy(racket.position); }
      // Only the turning counts: a racket that glides to the ball leaves no trail.
      const fast = dt > 0 ? a.set(0, OUTER, 0).applyQuaternion(racket.quaternion).distanceTo(b.set(0, OUTER, 0).applyQuaternion(wasQ)) / dt : 0;
      const now = Math.max(0, Math.min(1, (fast - 2.5) / 3.5));
      pos.copyWithin(STEPS * 6, 0);
      age.copyWithin(STEPS, 0);
      strength.copyWithin(STEPS, 0);
      let seen = false;
      for (let i = 0; i < N; i++) {
        if (i < STEPS) {
          const k = 1 - i / STEPS;
          q.slerpQuaternions(wasQ, racket.quaternion, k);
          at.lerpVectors(wasAt, racket.position, k);
          a.set(0, OUTER, 0).applyQuaternion(q).add(at).toArray(pos, i * 6);
          b.set(0, INNER, 0).applyQuaternion(q).add(at).toArray(pos, i * 6 + 3);
          age[i] = dt * (1 - k);
          strength[i] = now;
        } else age[i] += dt;
        const left = Math.max(0, 1 - age[i] / LIFE_S) * strength[i];
        glow[i * 2] = left * 0.95;
        glow[i * 2 + 1] = 0;
        if (left > 0) seen = true;
      }
      wasQ.copy(racket.quaternion);
      wasAt.copy(racket.position);
      mesh.visible = seen;
      if (!seen) return;
      mat.uniforms.uColor.value.set(TRAIL[side]);
      mat.uniforms.uRim.value.set(side === 'fh' ? 0xffffff : BLACK);     // it has to show on a red floor and a dark hall
      posAttr.needsUpdate = glowAttr.needsUpdate = true;
    };
  }

  function html(tag, cls, parent, text) {
    const e = document.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  }

  function init(THREE, box, msg) {
    const S = SH.stage3d, scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    box.innerHTML = '';
    box.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3b3480, 2.4));
    app = { THREE, scene, renderer, toon: SH.toon.material(THREE, { rim: '#9ccfff' }), badges: [], views: [] };
    app.arena = window.SH_PONG_ARENA.createArena(THREE, { scene, renderer });
    app.sparks = S.createSparkPool(THREE, scene, 28, new THREE.SphereGeometry(0.012, 5, 4), { glow: true });
    app.spark = new THREE.Vector3();

    const people = msg.players.filter(id => !isBot(id)), ballGeo = new THREE.SphereGeometry(R * 1.25, 18, 14);
    const newBall = () => { const m = new THREE.Mesh(ballGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55 })); m.visible = false; scene.add(m); return m; };
    byId = {};
    const board = html('div', 'pp-board', box);
    ends = msg.players.slice(0, 2).map((id, i) => {
      const root = new THREE.Group();                          // everything of a player, seen from their own end
      root.rotation.y = i === 0 ? 0 : Math.PI;
      scene.add(root);
      const end = byId[id] = { id, i, root, bot: isBot(id), aimed: isBot(id), follow: createFollower(), play: createPractice(), stance: createStance({ bot: isBot(id) }), mood: '', sayUntil: 0, callUntil: 0, lookX: 0, punch: 0 };
      end.racket = buildRacket(THREE);
      root.add(end.racket);
      end.trail = createSwingTrail(THREE, root);
      end.ball = newBall();
      end.ballShade = app.arena.spot(0.12, 0.55);
      // The player: their lobby avatar behind the table. You see your rival, not yourself.
      const rig = (end.bot && SH.aiRobotRig && SH.aiRobotRig(THREE, nameOf(id))) || SH.avatarRig(THREE, avatarOf(id), { smooth: true });
      if (rig.robotKind === 'boot') window.SH_PONG_SWEATER.wearSweater(THREE, rig);
      end.body = SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim: SIDES[i] }) });
      end.body.group.scale.setScalar(1.02);
      freeArm(end);
      end.figure = new THREE.Group();
      end.figure.add(end.body.group);
      end.figure.position.z = 2.3;
      end.figure.rotation.y = Math.PI;
      root.add(end.figure);
      end.figure.traverse(o => o.layers.set(1 + i));
      end.floorShade = app.arena.spot(1.5, 0.6);

      const b = { root: html('div', 'pp-side', board) };
      b.root.style.setProperty('--side', SIDES[i]);
      const face = html('img', 'pp-face', b.root);
      face.alt = '';
      face.src = SH.avatarDataUrl ? SH.avatarDataUrl(avatarOf(id)) : '';
      html('div', 'pp-name', b.root, nameOf(id));
      b.score = html('div', 'pp-points', b.root, '0');
      app.badges.push(b);

      const slot = people.indexOf(id);
      if (slot >= 0) {
        end.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 40);
        end.camera.layers.enable(1 + (1 - i));
        root.add(end.camera);
        app.views.push(end);
        const left = people.length > 1 ? `${25 + slot * 50}%` : '50%';
        end.note = html('div', 'pp-note', box);
        end.call = html('div', 'pp-call', box);
        html('div', 'pp-shout', end.call, '');
        html('div', 'pp-detail', end.call, '');
        end.note.style.left = end.call.style.left = left;
      }
      return end;
    });
    if (people.length > 1) html('div', 'pp-split', box);
    // A match has its own ball; the balls of the warm-up are each player's own.
    app.ball = newBall();
    app.ballShade = app.arena.spot(0.12, 0.6);

    app.camera = app.views[0].camera;
    app.governor = S.createFrameGovernor(resize);
    function resize() {
      S.fit(renderer, app.camera, box, app.governor.pixels());
      for (const v of app.views) {
        v.camera.aspect = box.clientWidth / app.views.length / Math.max(1, box.clientHeight);
        v.camera.fov = app.views.length > 1 ? 54 : 45;
        v.camera.updateProjectionMatrix();
      }
    }
    resize();
    onResize = resize;
    window.addEventListener('resize', onResize);
    match = createMatch({ bots: ends.map(e => e.bot) });
    badge();
  }

  // --- The course of the match
  function beginMatch() {
    stage = 'play';
    for (const e of ends) { e.ball.visible = e.ballShade.visible = false; say(e, ''); tell(e, { type: 'step', step: 'play' }); shout(e, 'Play!', 'First to 11', '#facc15'); }
    nextServe = clock + 0.9;
    badge();
  }

  function warmup() {
    const all = ends.every(e => e.aimed), started = last.pointSerial > 0;
    if (startAt === null && (all || clock > WAIT_S)) startAt = clock + (started ? 1 : WARMUP_S);
    for (const e of app.views) {
      if (e.sayUntil > clock) continue;
      const rival = ends[1 - e.i];
      say(e, !e.aimed ? 'Hold your phone as if you\u2019re reading it' : startAt === null ? clock % 8 < 4 ? RULE : `Warm up! Waiting for ${nameOf(rival.id)}` : startAt - clock > 3 ? RULE : '');
    }
    if (startAt === null) return;
    const left = Math.ceil(startAt - clock);
    if (left <= 0) { audio.count(true); beginMatch(); } else if (left <= 3 && left < counted) {
      counted = left;
      audio.count(false);
      for (const e of app.views) shout(e, String(left), '', '#fff');
    }
  }

  function serveNext() {
    if (nextServe === null || clock < nextServe || report || last.phase !== 'playing') return;
    nextServe = null;
    const [a, b] = ends.map(e => last.scores[e.id] || 0), i = Math.max(0, ends.findIndex(e => e.id === last.serverId));
    match.serve(i, [a - b, b - a]);
    const top = Math.max(a, b), point = top >= 10 && a !== b;
    for (const e of ends) {
      e.mood = 'ready';
      if (point) shout(e, 'Match point', nameOf(ends[a > b ? 0 : 1].id), '#facc15');
      else if (a === b && a >= 10) shout(e, 'Deuce', 'Two points ahead wins', '#facc15');
      say(e, e.i === i && !e.bot ? (e.aimed ? 'Your serve: lift to toss, then swing' : 'Hold your phone as if you\u2019re reading it') : '');
    }
    badge();
  }

  /** The score goes to the server through a phone, again and again until it is in. */
  function sendReport() {
    if (!report || clock < report.next) return;
    const people = ends.filter(e => !e.bot), to = people[report.tries % people.length];
    report.tries += 1;
    report.next = clock + RESEND_S;
    send({ type: 'RTC_SIGNAL', toPlayerId: to.id, signal: { ppPoint: { winnerId: report.winnerId, serial: report.serial } } });
  }

  function pointWon(e) {
    const won = ends[e.winner], lost = ends[1 - e.winner];
    report = { winnerId: won.id, serial: (last.pointSerial || 0) + 1, tries: 0, next: 0 };
    const a = (last.scores[won.id] || 0) + 1, b = last.scores[lost.id] || 0, final = a >= 11 && a - b >= 2;
    const long = e.rally >= 12 ? `What a rally! ${e.rally} shots` : '';
    shout(won, e.why === 'ace' ? 'Ace!' : 'Point!', long, '#7dffb0');
    shout(lost, { net: 'Net', out: 'Out', fault: 'Fault', ace: 'Ace' }[e.why] || (lost.tooEarly ? 'Too early' : 'Too late'), long, '#ffb4bf');
    won.mood = 'win';
    lost.mood = 'lose';
    for (const end of ends) { tell(end, { type: 'point', won: end === won }); say(end, ''); }
    app.arena.cheer(Math.min(1, 0.45 + e.rally * 0.05));
    audio.crowd(Math.min(1, 0.3 + e.rally * 0.05));
    if (ends.some(x => x.bot)) audio.point(!won.bot);
    if (final) slow = 1.1;
  }

  function toWorld(end, v) { return end.i === 0 ? v : [-v[0], v[1], -v[2]]; }

  function hitSeen(end, e, at) {
    tell(end, { type: 'hit', kind: e.kind, power: e.power, x: e.x, y: e.y });
    if (end.bot) audio.tock(e.power, e.kind);
    app.spark.set(at[0], at[1], at[2]);
    if (e.kind !== 'tap') app.sparks.burst(app.spark, e.kind === 'edge' ? 0x94a3b8 : e.power > 0.6 ? 0xffc46b : 0xffffff, e.power > 0.6 ? 7 : 3, 1.6, 0.6, 5);
    if (e.kind === 'smash') { app.arena.cheer(0.4); end.punch = 1; }
  }

  function describe(end, e) {
    const name = e.kind === 'edge' ? 'Off the edge' : SHOTS[e.kind];
    if (!name) { say(end, ''); return; }
    // Two players share the screen: praise takes the place of the speed.
    const shot = e.kind === 'edge' || !WINGS[e.wing] ? name[0].toUpperCase() + name.slice(1) : `${WINGS[e.wing]} ${name}`;
    say(end, e.clean > 0.9 && e.rally !== 0 ? `Perfect! ${shot}` : `${shot} ${Math.round(e.pace * 3.6)} km/h`);
    end.sayUntil = clock + 1.1;
  }

  function played(e) {
    const b = match.ball;
    if (e.type === 'hit') {
      const end = ends[e.by];
      for (const x of ends) x.tooEarly = false;
      if (e.again) { describe(end, e); return; }
      if (end.bot) end.stance.struck();
      hitSeen(end, e, [b.x, b.y, b.z]);
      describe(end, e);
    } else if (e.type === 'table') { audio.table(); app.arena.ring(e.x, e.z, e.live ? SIDES[1 - e.side] : '#94a3b8'); } else if (e.type === 'net' || e.type === 'cord') audio.net();
    else if (e.type === 'floor') audio.floor();
    else if (e.type === 'toss') { audio.toss(); say(ends[e.by], 'Swing!'); } else if (e.type === 'dropped') say(ends[e.by], 'Your serve: lift to toss, then swing');
    else if (e.type === 'early') ends[e.by].tooEarly = true;   // told only if the ball is lost: the real stroke may still come
    else if (e.type === 'point') pointWon(e);
    else if (e.type === 'ready') { nextServe = clock + 0.25; for (const end of ends) tell(end, { type: 'rest' }); }
  }

  /** ball: where it is, and x: where it will be met if it is on its way, both seen from this end. */
  function placeRacket(end, dt, hand, pose, ball, shown, x) {
    const s = end.stance, far = shown ? Math.hypot(ball[0] - hand.blade[0], ball[1] - hand.blade[1], ball[2] - hand.blade[2]) : 9;
    s.step(dt, pose, hand, x, far);
    end.racket.position.set(s.at[0], s.at[1], s.at[2]);
    end.racket.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]);
    end.trail(dt, end.racket, s.side);
    shadeRacket(end, s.q, s.at, ball, shown);
  }

  /** Where the ball of the match will be met by this end, or null when it is not on its way there. */
  function comingTo(end) {
    const meet = match.phase === 'rally' && match.ball.vz * (end.i === 0 ? 1 : -1) > 0 ? match.meeting() : null;
    return meet ? meet.x : null;
  }

  function placeBall(mesh, shade, x, y, z, shown) {
    mesh.visible = shown;
    mesh.position.set(x, y, z);
    const over = Math.abs(x) < TABLE.halfW && Math.abs(z) < TABLE.halfL && y > TABLE.top;
    shade.visible = shown;
    shade.position.set(x, over ? TABLE.top + 0.005 : 0.012, z);
    const high = y - shade.position.y;
    shade.scale.setScalar(over ? 0.75 + high * 0.9 : 1.6);
    shade.material.opacity = 0.75 / (1 + high * 1.6);
  }

  function frame(dt) {
    clock += dt;
    if (slow > 0) { slow -= dt; dt *= 0.32; }
    const now = wall(), poses = ends.map(e => { const s = e.follow.at(now); return s ? { q: s.q, p: s.p, v: s.v, live: e.follow.fresh(now) } : STILL; });
    if (stage === 'warmup') {
      warmup();
      for (const end of ends) {
        if (end.bot || stage !== 'warmup') continue;
        const pose = poses[end.i];
        if (end.aimed) for (const e of end.play.step(dt, pose)) {
          if (e.type === 'tap' || e.type === 'hit') { const b = end.play.ball; if (!e.again) hitSeen(end, e, toWorld(end, [b.x, b.y, b.z])); if (e.type === 'hit') describe(end, e); } else if (e.type === 'table') audio.table();
          else if (e.type === 'missed') tell(end, { type: 'rest' });
        }
        const b = end.play.ball, on = end.play.phase !== 'wait', at = toWorld(end, [b.x, b.y, b.z]);
        placeBall(end.ball, end.ballShade, at[0], at[1], at[2], on);
        placeRacket(end, dt, end.play.hand, pose, [b.x, b.y, b.z], on, end.play.phase === 'feed' && b.vz > 0 ? b.x + b.vx * Math.max(0, 1.5 - b.z) / b.vz : null);
      }
      const bot = ends.find(e => e.bot);
      if (bot) { match.step(dt, poses); placeRacket(bot, dt, match.ends[bot.i].hand, match.ends[bot.i], [0, 0, 0], false, null); }
    } else {
      serveNext();
      sendReport();
      for (const e of match.step(dt, poses)) played(e);
      const b = match.ball, on = match.phase !== 'idle';
      placeBall(app.ball, app.ballShade, b.x, b.y, b.z, on);
      app.arena.trailTo(on && (match.phase === 'rally' || match.phase === 'point'), app.ball.position, b.spin);
      for (const end of ends) placeRacket(end, dt, match.ends[end.i].hand, end.bot ? match.ends[end.i] : poses[end.i], toWorld(end, [b.x, b.y, b.z]), on, comingTo(end));
    }

    for (const end of ends) {
      const hand = stage === 'play' ? match.ends[end.i].hand : end.play.hand, before = end.figure.position.x, { stand, twist } = end.stance;
      const x = before + (hand.blade[0] * 0.8 + stand - before) * (1 - Math.exp(-dt * 7));
      end.figure.position.x = x;
      end.figure.rotation.y = Math.PI + twist * 0.45;
      SH.toon.animate(end.body, { dt, side: Math.max(-1, Math.min(1, -(x - before) / Math.max(dt, 0.001) * 0.5)), mood: end.mood || 'ready', twist: Math.max(-0.7, Math.min(0.7, hand.blade[0] * 0.15 + twist)) });
      end.floorShade.position.set(x * (end.i === 0 ? 1 : -1), 0.011, end.i === 0 ? 2.3 : -2.3);
      if (end.sayUntil && clock > end.sayUntil) { end.sayUntil = 0; say(end, ''); }
      if (end.callUntil && clock > end.callUntil) { end.callUntil = 0; end.call.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }); }
    }
    app.arena.update(dt);
    app.sparks.update(dt);
    draw(dt);
  }

  function draw(dt) {
    const { renderer, scene, views } = app, el = renderer.domElement, w = el.clientWidth / views.length, tall = el.clientHeight;
    renderer.setScissorTest(views.length > 1);
    views.forEach((v, i) => {
      // The eye leans a little with the racket: enough to feel the room, too little to lose the ball.
      const hand = stage === 'play' ? match.ends[v.i].hand : v.play.hand;
      v.lookX += (hand.body + Math.max(-0.5, Math.min(0.5, hand.blade[0] - hand.home.x)) * 0.34 - v.lookX) * (1 - Math.exp(-dt * 4));
      v.punch = Math.max(0, v.punch - dt * 3);
      const split = views.length > 1;                // half a screen: not as far back, or the ball gets small
      v.camera.position.set(v.lookX, (split ? 1.79 : 1.84) + Math.sin(v.punch * 9) * 0.012 * v.punch, (split ? 3.45 : 3.72) - v.punch * 0.07);
      v.camera.rotation.set(split ? -0.235 : -0.23, v.lookX * 0.16, 0);
      v.camera.updateWorldMatrix(true, false);
      app.arena.faceTrail(app.spark.setFromMatrixPosition(v.camera.matrixWorld));
      renderer.setViewport(i * w, 0, w, tall);
      renderer.setScissor(i * w, 0, w, tall);
      renderer.render(scene, v.camera);
    });
  }

  function startLoop() {
    let before = performance.now();
    const tick = t => {
      raf = requestAnimationFrame(tick);
      const ms = Math.max(0, t - before);
      before = t;
      app.governor.tick(ms);
      frame(Math.min(0.05, ms / 1000));
    };
    raf = requestAnimationFrame(tick);
  }

  function finish() {
    const won = byId[last.winner];
    if (!won || app.done) return;
    app.done = true;
    nextServe = null;
    for (const e of ends) {
      e.mood = e === won ? 'win' : 'lose';
      say(e, '');
      shout(e, e === won && !e.bot ? 'You win!' : `${nameOf(won.id)} wins!`, `${last.scores[won.id]} \u2013 ${last.scores[ends[1 - won.i].id]}`, '#facc15');
      e.callUntil = clock + 600;
    }
    app.arena.cheer(3);
    audio.crowd(1);
    audio.win();
  }

  function render(msg) {
    const fresh = !last;
    last = msg;
    if (report && msg.pointSerial >= report.serial) report = null;
    if (app) { badge(); if (msg.phase === 'finished') finish(); }
    const content = document.getElementById('gameContent');
    if (!fresh || !content || content.querySelector('.pp-tv')) return;
    content.innerHTML = '<div class="pp-tv"><div id="ppStage" class="pp-stage"></div></div>';
    const box = document.getElementById('ppStage');
    SH.loadThree().then(THREE => {
      if (!box.isConnected || app) return;
      audio.setMuted(muted);
      init(THREE, box, last);
      startLoop();
      for (const e of ends) link.connect(e.id);
      // Each half says itself who is getting ready, and the warm-up runs meanwhile: no list, no start signal.
      wait = SH.waitForReady({ box: null, players: ends, onReady(id, r) { setLeft(byId[id], r.left); aimed(byId[id]); }, onStart() {} });
      if (last.phase === 'finished') finish();
    }).catch(err => { console.error('[pingpong]', err); box.textContent = 'The table could not be loaded. Go back to the lobby and start again.'; });
  }

  function leave() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    if (onResize) window.removeEventListener('resize', onResize);
    onResize = null;
    link.close();
    wait?.close();
    if (app) {
      // The picture that stays behind the lobby's banner is the winner's half, drawn over the whole TV.
      app.renderer.setScissorTest(false);
      app.renderer.setViewport(0, 0, app.renderer.domElement.clientWidth, app.renderer.domElement.clientHeight);
      app.camera.aspect = app.renderer.domElement.clientWidth / Math.max(1, app.renderer.domElement.clientHeight);
      app.camera.updateProjectionMatrix();
      SH.stage3d.dispose(app);
      app.toon.dispose();
    }
    app = match = report = last = startAt = wait = null;
    ends = [];
    byId = {};
    stage = 'warmup';
    clock = slow = nextServe = 0;
    counted = 9;
  }

  SH.registerGame('pingpong', {
    render,
    onLeave: leave,
    onMute(m) { muted = m; audio.setMuted(m); },
    onRtcSignal(msg) {
      const id = msg.fromPlayerId, sig = msg.signal;
      if (!id || !sig || (sig.getReady && !wait) || wait?.signal(id, sig)) return;
      if (sig.ppIn) fromPhone(id, { ...sig.ppIn, iid: sig.iid }, true);
      else link.signal(id, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const ids = msg.players.slice().sort((a, b) => msg.scores[b] - msg.scores[a]);
      return { entries: ids.map((id, i) => ({ id, name: names[id] || nameOf(id), valueText: String(msg.scores[id]), rank: i + 1 })), roundLabel: 'First to 11' };
    },
  });
})();
