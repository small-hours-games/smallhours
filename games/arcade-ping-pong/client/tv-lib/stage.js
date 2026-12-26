// Small Hours Ping Pong: the picture. Builds the place, the table, both players and their paddles, and
// puts them where the match (or a replay) says. What happens and when is up to tv.js.
//
//   const stage = SH_PONG_STAGE.createStage(box, { place, seats, players });
//     seats     the ends that people look from, left to right
//     players   per end: { id, bot, name, avatar, robot (name for SH.character.load and SH.aiRobotRig), color }
//   if (await stage.build(THREE)) ...        in steps, so the page stays alive; false when closed meanwhile
//   stage.arena, fx, board, show, cameras    the parts, once it is built
//   stage.ball(i, ball, on)                  two balls: the match has the first, a warm-up may use both
//   stage.racket(i, dt, r, ball)             r: { at, q, side }, seen from end i; ball: in the world, or null
//   stage.figure(i, dt, r, mood)             r: { body, twist, blade }: the same end's own space
//   stage.eye(i, look, punch)                puts the camera of end i where the match is seen from
//   stage.cut()                              the picture jumps: no ribbon from the last place to this one
//   stage.render()   stage.close()
(function () {
  'use strict';

  const { inv, turn } = window.SH_PONG_RACKET;
  const { TABLE, R } = window.SH_PONG_BALL;
  const { BLADE_UP, BLADE_R } = window.SH_PONG_HAND;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /**
   * THREE with rounder shapes made of fewer pieces. The robots are built for close-ups in the lobby show;
   * across the table nobody sees the difference, but Nova-7's 39,000 triangles cost frames on a TV (15,000 now).
   */
  function coarse(THREE) {
    const less = (n, usual, least) => Math.max(least, Math.round((n ?? usual) * 0.6));
    return {
      ...THREE,
      SphereGeometry: function (r, w, h, ...more) { return new THREE.SphereGeometry(r, less(w, 32, 8), less(h, 16, 6), ...more); },
      CylinderGeometry: function (a, b, h, n, ...more) { return new THREE.CylinderGeometry(a, b, h, less(n, 32, 8), ...more); },
      CapsuleGeometry: function (r, l, c, n) { return new THREE.CapsuleGeometry(r, l, less(c, 4, 3), less(n, 8, 7)); },
      TorusGeometry: function (r, t, a, b, ...more) { return new THREE.TorusGeometry(r, t, less(a, 12, 5), less(b, 48, 10), ...more); },
      ExtrudeGeometry: function (shape, o) { return new THREE.ExtrudeGeometry(shape, { ...o, curveSegments: Math.min(o.curveSegments ?? 12, 4), bevelSegments: Math.min(o.bevelSegments ?? 3, 2) }); },
    };
  }

  function createStage(box, { place, seats, players }) {
    const S = SH.stage3d, split = seats.length > 1;
    const stage = { cameras: [], place, governor: null }, app = { renderer: null, scene: null, camera: null };
    let ends = [], balls = [], closed = false, building = false, toon = null;

    /** The sculpted character of a player, or null: then today's plain figure plays. Nobody waits long for it. */
    const nameOf = p => (p.robot ? window.SH_PONG_SWEATER.dressed(p.robot) : p.avatar);
    const loadKind = async (THREE, p) => { const kind = await SH.character?.load(THREE, nameOf(p)); return kind?.fallback || !SH.characterArm ? null : kind; };
    if (SH.character) for (const p of players) SH.character.load(null, nameOf(p));      // the files come while Three.js does

    /** Lets the page breathe between two parts of the work. false: the game was left meanwhile. */
    const pause = () => new Promise(done => requestAnimationFrame(() => setTimeout(() => done(!closed), 0)));

    async function build(THREE) {
      building = true;
      try {
        return await steps(THREE);
      } finally {
        building = false;
        if (closed) free();
      }
    }

    async function steps(THREE) {
      if (!await pause()) return false;                      // the words on the page are seen first
      const scene = app.scene = new THREE.Scene(), renderer = app.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      stage.renderer = renderer;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x3b3480, 2.4));
      toon = SH.toon.material(THREE, { rim: '#9ccfff' });
      const arena = stage.arena = window.SH_PONG_ARENA.createArena(THREE, { scene, renderer, place });
      if (!await pause()) return false;

      const looks = [];
      for (const [i, p] of players.entries()) {
        const kind = await loadKind(THREE, p);
        if (closed) return false;
        ends.push(buildEnd(THREE, scene, arena, i, p, looks, kind));
        if (!await pause()) return false;
      }
      balls = players.map(() => {
        const mesh = window.SH_PONG_FX.createBall(THREE, R * 1.25);
        mesh.visible = false;
        scene.add(mesh);
        const shade = arena.spot(0.12, 0.6);
        shade.visible = false;
        return { mesh, shade };
      });
      stage.cameras = seats.map(i => {
        const c = new THREE.PerspectiveCamera(split ? 54 : 45, 1, 0.1, 40);
        c.layers.enable(1 + (1 - i));                        // you see your rival, not yourself
        ends[i].root.add(c);
        return c;
      });
      app.camera = stage.cameras[0];
      stage.fx = window.SH_PONG_FX.createEffects(THREE, scene);
      stage.show = window.SH_PONG_SHOW.createShow(THREE, { views: seats, scene });
      stage.board = window.SH_PONG_BOARD.createBoard(THREE, { views: seats, names: players.map(p => p.name), colors: players.map(p => p.color), box, faces: players.map(p => (SH.avatarDataUrl ? SH.avatarDataUrl(p.avatar) : '')) });
      stage.governor = S.createFrameGovernor(resize, !split ? 0 : place === 'hall' ? 2 : 1);     // measured on the TV
      resize();
      window.addEventListener('resize', resize);
      if (!await pause()) return false;

      // Everything goes to the chip now: a shader or a picture that comes during a rally costs it a ball.
      seats.forEach(i => stage.eye(i, 0, 0));
      if (renderer.compileAsync) await renderer.compileAsync(scene, app.camera); else renderer.compile(scene, app.camera);
      if (closed) return false;
      const maps = new Set();
      scene.traverse(o => { if (o.material && o.material.map) maps.add(o.material.map); });
      let n = 0;
      for (const map of maps) { renderer.initTexture(map); if (++n % 4 === 0 && !await pause()) return false; }
      stage.board.warm(renderer);
      if (!await pause()) return false;
      // Once with yourself in the picture too: a replay must not be the first to send that figure to the chip.
      const masks = stage.cameras.map(c => c.layers.mask);
      stage.cameras.forEach(c => { c.layers.enable(1); c.layers.enable(2); });
      ends.forEach(e => { e.shown.frustumCulled = false; });
      stage.render();
      if (split) { ends.forEach(e => e.player?.detail(false)); stage.render(true); }      // and the light meshes of a split screen
      ends.forEach(e => { e.shown.frustumCulled = true; });
      stage.cameras.forEach((c, k) => { c.layers.mask = masks[k]; });
      stage.render();
      box.insertBefore(renderer.domElement, box.firstChild);
      return true;
    }

    function buildEnd(THREE, scene, arena, i, p, looks, kind) {
      const root = new THREE.Group();                        // everything of a player, seen from their own end
      root.rotation.y = i === 0 ? 0 : Math.PI;
      scene.add(root);
      const look = window.SH_PONG_PADDLES.lookFor(p.id, looks), racket = window.SH_PONG_PADDLES.createPaddle(THREE, { toon, look });
      looks.push(look);
      root.add(racket);
      const swing = window.SH_PONG_PADDLES.createSwing(THREE, root);
      const end = { root, racket, swing, was: 0, shade: arena.spot(1.5, 0.6) };
      try {
        if (kind) end.player = window.SH_PONG_FIGURE.createFigure(THREE, kind, { color: p.color, left: p.left });
      } catch (err) { console.warn('[pingpong] no character for', p.name, err); }
      if (end.player) {
        end.figure = end.player.group;
        end.shown = end.player.character.mesh;
      } else plainFigure(THREE, p, end);
      root.add(end.figure);
      end.figure.traverse(o => o.layers.set(1 + i));
      return end;
    }

    /** The figure without a sculpted file: the platform's old rigs, without the arm that holds the racket. */
    function plainFigure(THREE, p, end) {
      const rig = (p.robot && SH.aiRobotRig && SH.aiRobotRig(coarse(THREE), p.robot)) || SH.avatarRig(THREE, p.avatar, { smooth: true });
      if (rig.robotKind === 'boot') window.SH_PONG_SWEATER.wearSweater(THREE, rig); else if (p.robot === 'Turbo') window.SH_PONG_SWEATER.flyBlue(THREE, rig);
      const body = end.body = SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim: p.color }) }), figure = end.figure = end.shown = new THREE.Group();
      body.group.scale.setScalar(1.02);
      figure.add(body.group);
      figure.position.z = 2.3;
      figure.rotation.y = Math.PI;
      freeArm(end, p.left);
    }

    /** Across the table in half a screen a figure is small: the light mesh will do. Cameras belong to the root of an end or to the world. */
    function farOff(c, e) {
      const a = c.matrixWorld.elements, b = e.figure.matrixWorld.elements;
      return Math.hypot(a[12] - b[12], a[14] - b[14]) > 4.4;
    }

    /** The hand with the racket. A plain figure's arm on that side is not drawn; it looks at us, so its armL is on the player's right. */
    function freeArm(end, left) {
      if (end.player) { end.player.setLeft(!!left); return; }
      end.body.armL.visible = !!left;
      end.body.armR.visible = !left;
    }

    function resize() {
      S.fit(app.renderer, app.camera, box, stage.governor.pixels());
      for (const c of stage.cameras) {
        c.aspect = box.clientWidth / seats.length / Math.max(1, box.clientHeight);
        c.updateProjectionMatrix();
      }
      stage.board.resize(box.clientWidth, box.clientHeight);
    }

    /** The ball's shadow falls straight down on a racket held flat and straight ahead on one held up. */
    function shadeRacket(shade, { q, at }, ball) {
      shade.visible = false;
      if (!ball) return;
      const back = inv(q), b = turn(back, [ball[0] - at[0], ball[1] - at[1], ball[2] - at[2]]);
      const flat = Math.abs(turn(q, [0, 0, 1])[1]) > 0.45, side = b[2] >= 0 ? 1 : -1;
      const ray = flat ? turn(back, [0, -1, 0]) : [0, 0, -side];
      if (flat && ray[2] * side > -0.2) return;               // the ball is under the racket
      const far = (side * 0.0135 - b[2]) / ray[2], x = b[0] + ray[0] * far, y = b[1] + ray[1] * far - BLADE_UP;
      const size = R * (1.1 + Math.min(1, far) * 1.1), room = BLADE_R * 0.97 - Math.hypot(x, y / 1.06);
      if (far < 0 || far > 1.1 || room < size * 0.35) return;
      const s = Math.min(size, room);                         // never past the edge
      shade.position.set(x, BLADE_UP + y, side * 0.0142);
      shade.scale.set(s, s, 1);
      shade.material.opacity = 0.62 * (1 - far / 1.1);
      shade.visible = true;
    }

    /** The picture that stays behind the lobby's banner is the first view, drawn over the whole TV. */
    function free() {
      window.removeEventListener('resize', resize);
      stage.board?.dispose();
      if (app.renderer) {
        const { domElement: el } = app.renderer;
        app.renderer.setScissorTest(false);
        app.renderer.setViewport(0, 0, el.clientWidth, el.clientHeight);
        if (app.camera) { app.camera.aspect = el.clientWidth / Math.max(1, el.clientHeight); app.camera.updateProjectionMatrix(); }
        S.dispose(app);
      }
      toon?.dispose();
    }

    return Object.assign(stage, {
      build,
      setLeft(i, left) { players[i].left = left; if (ends[i]) freeArm(ends[i], left); },

      ball(i, { x, y, z }, on) {
        const { mesh, shade } = balls[i];
        mesh.visible = shade.visible = on;
        if (!on) return;
        mesh.position.set(x, y, z);
        const over = Math.abs(x) < TABLE.halfW && Math.abs(z) < TABLE.halfL && y > TABLE.top;
        shade.position.set(x, over ? TABLE.top + 0.005 : 0.012, z);
        const high = y - shade.position.y;
        shade.scale.setScalar(over ? 0.75 + high * 0.9 : 1.6);
        shade.material.opacity = 0.75 / (1 + high * 1.6);
      },

      racket(i, dt, r, ball) {
        const { racket, swing } = ends[i], s = i === 0 ? 1 : -1;
        racket.position.set(r.at[0], r.at[1], r.at[2]);
        racket.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
        swing(dt, racket, r.side);
        shadeRacket(racket.userData.shade, r, ball && [ball.x * s, ball.y, ball.z * s]);
      },

      figure(i, dt, r, mood) {
        const e = ends[i], s = i === 0 ? 1 : -1;
        if (e.player) {
          // Playing alone you never see yourself but in a replay and at the end: until then that figure costs nothing.
          if (!stage.cameras.some(c => c.layers.mask & 1 << 1 + i)) { e.rests = true; return; }
          if (e.rests) { e.rests = false; e.player.cut(); }
          e.player.step(dt, r, mood, balls[i].mesh.visible ? balls[i].mesh.position : balls[1 - i].mesh.visible ? balls[1 - i].mesh.position : null);
          e.shade.position.set(e.figure.position.x * s, 0.011, e.figure.position.z * s);
          return;
        }
        const pace = (r.body - e.was) / Math.max(dt, 0.001);
        e.was = r.body;
        e.figure.position.x = r.body;
        e.figure.rotation.y = Math.PI + r.twist * 0.45;
        SH.toon.animate(e.body, { dt, side: clamp(-pace * 0.5, -1, 1), mood, twist: clamp(r.blade * 0.15 + r.twist, -0.7, 0.7) });
        e.shade.position.set(r.body * s, 0.011, 2.3 * s);
      },

      eye(i, look, punch) {
        const c = stage.cameras[seats.indexOf(i)];
        if (!c) return;
        // Half a screen: not as far back, or the ball gets small.
        c.position.set(look, (split ? 1.79 : 1.84) + Math.sin(punch * 9) * 0.012 * punch, (split ? 3.45 : 3.72) - punch * 0.07);
        c.rotation.set(split ? -0.235 : -0.23, look * 0.16, 0);
      },

      cut() { for (const e of ends) { e.swing.reset(); e.player?.cut(); } stage.fx.trail(false); },

      render(asIs) {
        if (split && !asIs) for (const [i, e] of ends.entries()) e.player?.detail(stage.cameras.some(c => c.layers.mask & 1 << 1 + i && !farOff(c, e)));
        const { renderer, scene } = app, w = box.clientWidth / seats.length, h = box.clientHeight;
        renderer.setScissorTest(split);
        stage.cameras.forEach((c, k) => {
          renderer.setViewport(k * w, 0, w, h);
          renderer.setScissor(k * w, 0, w, h);
          renderer.render(scene, c);
          stage.board.render(renderer, k, k * w, 0, w, h);
        });
      },

      close() {
        if (closed) return;
        closed = true;
        if (!building) free();                               // else the build stops at its next step and frees it
      },
    });
  }

  window.SH_PONG_STAGE = { createStage };
})();
