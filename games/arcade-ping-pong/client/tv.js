// Small Hours Ping Pong on the TV. So far the racket: each player sees their own end of the table,
// with the racket that moves as the phone does, and a ball to try it on.
(function () {
  'use strict';

  const { createFollower, mul, about } = window.SH_PONG_RACKET;
  const { TABLE, R } = window.SH_PONG_BALL;
  const { createPractice, BLADE_UP, BLADE_R } = window.SH_PONG_PRACTICE;
  const audio = window.SH_PONG_AUDIO;
  const RED = 0xd92b3a, BLACK = 0x20242e;
  const SHOTS = { topspin: 'Topspin', chop: 'Backspin', drive: 'Flat', lob: 'Lob', smash: 'Smash!' };
  // How a racket is held until its phone reports: up, a little to the side.
  const IDLE = mul(about([0, 0, 1], -0.35), mul(about([0, 1, 0], Math.PI), about([1, 0, 0], 0.15)));

  let app = null, ends = {}, raf = null, onResize = null;
  const isBot = id => String(id).startsWith('bot_');
  const clock = () => performance.now() / 1000;

  /** Numbers from a phone: a list of `n` finite ones within ±max, or null. */
  function numbers(list, n, max) {
    if (!Array.isArray(list) || list.length !== n || !list.every(Number.isFinite)) return null;
    return list.map(v => Math.max(-max, Math.min(max, v)));
  }
  function turnOf(list) {
    const q = numbers(list, 4, 1), l = q && Math.hypot(...q);
    return l > 0.5 ? q.map(v => v / l) : null;
  }

  function fromPhone(id, d) {
    const end = ends[id];
    if (!end || !d) return;
    if (d.type === 'racket') {
      const q = turnOf(d.q), p = numbers(d.p, 3, 0.5), v = numbers(d.v, 3, 40);
      if (q && p && v && Number.isFinite(d.t)) end.follow.push({ q, p, v, t: d.t }, clock());
      return;
    }
    if (!link.accept(id, d.iid)) return;
    if (d.type === 'aimed') { end.aimed = true; say(end, ''); } else if (d.type === 'stroke') {
      const q = turnOf(d.q), v = numbers(d.v, 3, 40);
      if (q && v && Number.isFinite(d.speed)) end.play.stroke({ q, v, speed: Math.max(0, Math.min(40, d.speed)) });
    }
  }

  const link = SH.tvLink({ label: 'pingpong-input', onMessage: fromPhone });

  function tell(id, payload) {
    if (!link.send(id, payload)) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { ppOut: payload } });
  }

  function say(end, text) {
    if (end.note.textContent !== text) end.note.textContent = text;
    end.note.hidden = !text;
  }

  function buildRacket(THREE, front, back) {
    const g = new THREE.Group();
    const mat = (color, glow) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
    const add = (geo, m, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(0, y, z || 0); g.add(o); return o; };
    const disc = depth => new THREE.CylinderGeometry(BLADE_R, BLADE_R, depth, 40).rotateX(Math.PI / 2).scale(1, 1.06, 1);
    add(disc(0.012), mat(0xd9a566, 0.12), BLADE_UP);
    add(disc(0.007).scale(0.975, 0.975, 1), mat(front, 0.22), BLADE_UP, 0.0095);
    add(disc(0.007).scale(0.975, 0.975, 1), mat(back, 0.22), BLADE_UP, -0.0095);
    add(new THREE.BoxGeometry(0.044, 0.17, 0.036), mat(0xc98d4e, 0.12), 0.07);
    add(new THREE.BoxGeometry(0.1, 0.045, 0.028), mat(0xc98d4e, 0.12), 0.155);
    return g;
  }

  function buildTable(THREE, scene) {
    const box = (w, h, d, color, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color })); m.position.set(x, y, z); scene.add(m); };
    const { halfW: w, halfL: l, top, net } = TABLE;
    box(w * 2, 0.04, l * 2, 0x1c2b57, 0, top - 0.02, 0);
    for (const s of [-1, 1]) {
      box(0.02, 0.002, l * 2, 0xf8fafc, s * (w - 0.01), top + 0.001, 0);
      box(w * 2, 0.002, 0.02, 0xf8fafc, 0, top + 0.001, s * (l - 0.01));
      box(0.07, top - 0.04, 0.07, 0xf8fafc, s * w * 0.75, (top - 0.04) / 2, l * 0.7);
      box(0.07, top - 0.04, 0.07, 0xf8fafc, s * w * 0.75, (top - 0.04) / 2, -l * 0.7);
    }
    box(0.006, 0.002, l * 2, 0xf8fafc, 0, top + 0.001, 0);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 + 0.3, net), new THREE.MeshBasicMaterial({ color: 0xdbe4ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    mesh.position.set(0, top + net / 2, 0);
    scene.add(mesh);
    box(w * 2 + 0.3, 0.014, 0.012, 0xf8fafc, 0, top + net, 0);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8e1f2c }));
    scene.add(floor);
  }

  function init(THREE, stage, msg) {
    const S = SH.stage3d, scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1530);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3b3480, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(1, 4, 1.5);
    scene.add(sun);
    buildTable(THREE, scene);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    stage.innerHTML = '';
    stage.appendChild(renderer.domElement);
    const people = msg.players.filter(id => !isBot(id));
    const ballGeo = new THREE.SphereGeometry(R * 1.25, 18, 14), shadeGeo = new THREE.CircleGeometry(R * 1.6, 18).rotateX(-Math.PI / 2);
    ends = {};
    msg.players.forEach((id, i) => {
      // Everything of a player hangs on their own end, so both play from +z towards the net.
      const root = new THREE.Group();
      root.rotation.y = i === 0 ? 0 : Math.PI;
      scene.add(root);
      const racket = buildRacket(THREE, i === 0 ? RED : BLACK, i === 0 ? BLACK : RED);
      const ball = new THREE.Mesh(ballGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 }));
      const shade = new THREE.Mesh(shadeGeo, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4 }));
      const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 40);
      root.add(racket, ball, shade, camera);
      camera.position.set(0, 1.78, 3.2);
      camera.rotation.x = -0.3;
      const note = document.createElement('div'), slot = people.indexOf(id);
      note.className = 'pp-note';
      note.style.left = people.length > 1 ? `${25 + slot * 50}%` : '50%';
      const end = ends[id] = { id, racket, ball, shade, camera, note, follow: createFollower(), play: createPractice(), aimed: false, sayUntil: 0 };
      if (slot >= 0) { stage.appendChild(note); say(end, 'Point your phone at the TV and tap'); }
    });

    const views = people.map(id => ends[id]);
    const governor = S.createFrameGovernor(resize);
    function resize() {
      S.fit(renderer, views[0].camera, stage, governor.pixels());
      for (const v of views) {
        v.camera.aspect = stage.clientWidth / views.length / Math.max(1, stage.clientHeight);
        v.camera.fov = views.length > 1 ? 52 : 44;
        v.camera.updateProjectionMatrix();
      }
    }
    app = { THREE, scene, renderer, camera: views[0].camera, views, governor };
    resize();
    onResize = resize;
    window.addEventListener('resize', onResize);
  }

  function happened(end, e, now) {
    if (e.type === 'tap' || e.type === 'hit') {
      if (!e.again) tell(end.id, { type: 'hit', kind: e.kind, power: e.power, x: e.x, y: e.y });
      if (e.type === 'hit') { say(end, `${SHOTS[e.kind]} ${Math.round(e.pace * 3.6)} km/h`); end.sayUntil = now + 1.6; }
    } else if (e.type === 'table') audio.table();
    else if (e.type === 'missed') tell(end.id, { type: 'rest' });
  }

  function frame(dt) {
    const now = clock();
    for (const end of app.views) {
      const seen = end.follow.at(now), pose = seen || { q: IDLE, p: [0, 0, 0], v: [0, 0, 0] };
      if (end.aimed) for (const e of end.play.step(dt, pose)) happened(end, e, now);
      const { ball, at, hand, phase } = end.play, h = at || hand;
      end.racket.position.set(h[0], h[1], h[2]);
      end.racket.quaternion.set(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
      end.ball.visible = phase !== 'wait';
      end.ball.position.set(ball.x, ball.y, ball.z);
      end.shade.visible = end.ball.visible && ball.y > TABLE.top && Math.abs(ball.x) < TABLE.halfW && Math.abs(ball.z) < TABLE.halfL;
      end.shade.position.set(ball.x, TABLE.top + 0.004, ball.z);
      if (end.sayUntil && now > end.sayUntil) { end.sayUntil = 0; say(end, ''); }
    }
    const { renderer, scene, views } = app, el = renderer.domElement, w = el.clientWidth / views.length, tall = el.clientHeight;
    renderer.setScissorTest(views.length > 1);
    views.forEach((v, i) => {
      renderer.setViewport(i * w, 0, w, tall);
      renderer.setScissor(i * w, 0, w, tall);
      renderer.render(scene, v.camera);
    });
  }

  function startLoop() {
    let last = performance.now();
    const tick = t => {
      raf = requestAnimationFrame(tick);
      const ms = Math.max(0, t - last);
      last = t;
      app.governor.tick(ms);
      frame(Math.min(0.05, ms / 1000));
    };
    raf = requestAnimationFrame(tick);
  }

  function render(msg) {
    const content = document.getElementById('gameContent');
    if (!content || content.querySelector('.pp-tv')) return;
    content.innerHTML = '<div class="pp-tv"><div id="ppStage" class="pp-stage"></div></div>';
    const stage = document.getElementById('ppStage');
    SH.loadThree().then(THREE => {
      if (!stage.isConnected || app) return;
      init(THREE, stage, msg);
      startLoop();
      msg.players.forEach(link.connect);
    }).catch(() => { stage.textContent = 'The table could not be loaded. Go back to the lobby and start again.'; });
  }

  function leave() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    if (onResize) window.removeEventListener('resize', onResize);
    onResize = null;
    link.close();
    if (app) { app.renderer.setScissorTest(false); SH.stage3d.dispose(app); }
    app = null;
    ends = {};
  }

  SH.registerGame('pingpong', {
    render,
    onLeave: leave,
    onMute(muted) { audio.setMuted(muted); },
    onRtcSignal(msg) {
      const id = msg.fromPlayerId, sig = msg.signal;
      if (!id || !sig) return;
      if (sig.ppIn) fromPhone(id, { ...sig.ppIn, iid: sig.iid });
      else link.signal(id, sig);
    },
    immersive: true,
    alwaysScoreboard: true,
    scoreboard(msg, { names }) {
      const ids = msg.players.slice().sort((a, b) => msg.scores[b] - msg.scores[a]);
      return { entries: ids.map((id, i) => ({ id, name: names[id] || 'AI', valueText: String(msg.scores[id]), rank: i + 1 })), roundLabel: 'First to 11' };
    },
  });
})();
