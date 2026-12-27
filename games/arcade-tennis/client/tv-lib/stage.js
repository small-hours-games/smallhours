// Small Hours Tennis: the picture. Builds the place, the court and both players, and puts everything where the
// match (or a replay) says. What happens and when is up to tv.js.
//
//   const stage = SH_TENNIS_STAGE.createStage(box, { place, seats, players });
//     seats     the ends that people look from, left to right
//     players   per end: { id, bot, name, avatar, robot (name for SH.aiRobotRig), color }
//   if (await stage.build(THREE)) ...        in steps, so the page stays alive; false when closed meanwhile
//   stage.arena, fx, board, show, cameras, bodies    the parts, once it is built
//   stage.ball(i, ball, on, alone)           two balls: the match has the first, a warm-up uses both, and there each
//                                            is seen by its own player alone
//   stage.player(i, dt, state)               state: as the players' update() takes it
//   stage.eye(i, dt, me, ball, meet)         the camera behind end i; me { x, z }; ball or null: a high one is followed up;
//                                            meet { x } or null: where this end will hit it, so that it stays in the picture
//   stage.cut()                              the picture jumps: nothing moves from the last place to this one
//   stage.render(wide)   stage.close()       wide: one picture over both halves (replay, pause, ending)
(function () {
  'use strict';

  const { R } = window.SH_TENNIS_BALL;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Behind the player, above their head and a little to the racket's side: there the ball comes from beside the
  // body and not from behind it.
  // Low and near enough at the bottom to see the feet and a ball that is met late.
  const ONE = { fov: 43, y: 4, back: 6.6, pitch: -0.24 }, TWO = { fov: 51, y: 4, back: 6.2, pitch: -0.22 };
  const ASIDE = 0.55, FOLLOW = 0.8, LAST_Z = 19.3, FIRST_Z = 13.2, SHADE = 0.3;

  function createStage(box, { place, seats, players }) {
    const S = SH.stage3d, split = seats.length > 1, view = split ? TWO : ONE;
    const stage = { cameras: [], bodies: [], place, governor: null }, app = { renderer: null, scene: null, camera: null };
    let balls = [], shades = [], eyes = [], whole = null, closed = false, building = false, spot = null;

    // The characters are on their way while the court is built; without a file it is the figure of before.
    const kindOf = (THREE, p) => (SH.character ? SH.character.load(THREE, p.robot || p.avatar) : Promise.resolve(null));
    for (const p of players) kindOf(null, p);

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
      const arena = stage.arena = window.SH_TENNIS_ARENA.createArena(THREE, { scene, renderer, place });
      if (!await pause()) return false;

      const looks = [];
      for (const [i, p] of players.entries()) {
        const look = window.SH_TENNIS_PLAYERS.lookFor(p.id, looks), far = split || !seats.includes(i);       // a picture drawn twice has to be lighter
        looks.push(look);
        const kind = await kindOf(THREE, p);
        if (closed) return false;
        const body = window.SH_TENNIS_PLAYERS.createPlayer(THREE, { avatar: p.avatar, robot: p.robot, look, far, end: i, left: p.left, size: split ? 1.1 : far ? 1.35 : 1, kind });
        scene.add(body.root);
        stage.bodies.push(body);
        shades.push(arena.spot(1.5, 0.6));
        if (!await pause()) return false;
      }
      stage.fx = window.SH_TENNIS_FX.createEffects(THREE, scene);
      balls = players.map((_, i) => {
        const mesh = stage.fx.ball(R), shade = arena.spot(SHADE, 0.7);
        mesh.visible = shade.visible = false;
        scene.add(mesh);
        return { mesh, shade, layer: 0, own: 1 + i };
      });
      stage.cameras = seats.map(i => {
        const c = new THREE.PerspectiveCamera(view.fov, 1, 0.1, 160), root = new THREE.Group();
        root.rotation.y = i === 0 ? 0 : Math.PI;             // everything a player sees is told from their own end
        c.layers.enable(1 + i);
        root.add(c);
        scene.add(root);
        eyes.push({ x: 0, z: 0, up: 0, set: false });
        return c;
      });
      app.camera = stage.cameras[0];
      whole = new THREE.PerspectiveCamera(view.fov, 1, 0.1, 160);
      spot = new THREE.Vector3();
      scene.add(whole);
      if (!await pause()) return false;
      const names = players.map(p => p.name), colors = players.map(p => p.color), faces = players.map(p => (SH.avatarDataUrl ? SH.avatarDataUrl(p.avatar) : ''));
      stage.show = window.SH_TENNIS_SHOW.createShow(THREE, { views: seats, scene, names, colors, faces, place: tr({ stadium: trKey('Night at the stadium'), seaside: trKey('Clay by the sea'), city: trKey('Tennis in the city') }[arena.place] || '') });
      stage.board = window.SH_TENNIS_BOARD.createBoard(THREE, { views: seats, names, colors, box, faces });
      // The stadium starts a step softer: at full HD the TV missed frames in the first seconds of play (55 fps, 60 like this).
      stage.governor = S.createFrameGovernor(resize, split ? 2 : place === 'stadium' ? 1 : 0);
      resize();
      window.addEventListener('resize', resize);
      if (!await pause()) return false;

      // Everything goes to the chip now: a shader or a picture that comes during a rally costs it a ball. One stroke
      // of each player too, for the ribbon behind the racket.
      const swing = { wing: 'fh', kind: 'flat', power: 0.6, t: 0 };
      players.forEach((_, i) => { for (let k = 0; k < 4; k++) { swing.t = 0.2 + k * 0.06; stage.player(i, 0.03, { x: 0, z: i ? -12.5 : 12.5, pose: null, swing, ballAt: null, mood: '', side: 'fh' }); } });
      balls.forEach((_, i) => stage.ball(i, { x: i, y: 1, z: 9 }, true));
      seats.forEach(i => stage.eye(i, 1, { x: 0, z: i ? -12.5 : 12.5 }, null));
      if (renderer.compileAsync) await renderer.compileAsync(scene, app.camera); else renderer.compile(scene, app.camera);
      if (closed) return false;
      const maps = new Set();
      scene.traverse(o => { if (o.material && o.material.map) maps.add(o.material.map); });
      let n = 0;
      for (const map of maps) { renderer.initTexture(map); if (++n % 4 === 0 && !await pause()) return false; }
      stage.board.warm(renderer);
      if (!await pause()) return false;
      for (const b of stage.bodies) b.warm(true);
      stage.render(false, true);                             // the arena draws all it has in its first picture
      if (!await pause()) return false;
      for (const b of stage.bodies) b.warm(false);
      stage.render(false, true);
      balls.forEach((_, i) => stage.ball(i, null, false));
      stage.cut();
      if (!await pause()) return false;
      box.insertBefore(renderer.domElement, box.firstChild);
      return true;
    }

    function resize() {
      S.fit(app.renderer, app.camera, box, stage.governor.pixels());
      const w = box.clientWidth, h = Math.max(1, box.clientHeight);
      for (const c of stage.cameras) {
        c.aspect = w / seats.length / h;
        c.updateProjectionMatrix();
      }
      whole.aspect = w / h;
      stage.board.resize(w, h);
    }

    /** Tells the board where a ball is in view k: the score must not hide a lob. */
    function clearOf(c, k) {
      for (const b of balls) {
        if (!b.mesh.visible || (b.layer && b.layer !== 1 + seats[k])) continue;
        spot.copy(b.mesh.position).project(c);
        if (spot.z < 1) stage.board.ballAt(k, spot.x, spot.y);
      }
    }

    /** The picture that stays behind the lobby's banner is the first view, drawn over the whole TV. */
    function free() {
      window.removeEventListener('resize', resize);
      stage.board?.dispose();
      for (const b of stage.bodies) b.dispose();
      if (!app.renderer) return;
      const { domElement: el } = app.renderer;
      app.renderer.setScissorTest(false);
      app.renderer.setViewport(0, 0, el.clientWidth, el.clientHeight);
      if (app.camera) {
        if (app.camera.view) app.camera.view.enabled = false;
        app.camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
        app.camera.updateProjectionMatrix();
      }
      S.dispose(app);
    }

    return Object.assign(stage, {
      build,
      setLeft(i, left) { players[i].left = left; stage.bodies[i]?.setLeft(left); },

      ball(i, at, on, alone) {
        const b = balls[i], layer = alone && split ? b.own : 0;
        b.mesh.visible = b.shade.visible = on;
        if (!on) return;
        if (layer !== b.layer) { b.layer = layer; b.mesh.traverse(o => o.layers.set(layer)); b.shade.layers.set(layer); }
        b.mesh.position.set(at.x, at.y, at.z);
        // The shadow tells how high it is: small and dark near the ground.
        const { shade } = stage.arena, high = Math.max(0, at.y - R);
        b.shade.position.x = at.x + shade.x * Math.min(high, 3) * 0.5;
        b.shade.position.z = at.z + shade.z * Math.min(high, 3) * 0.5;
        b.shade.scale.setScalar(SHADE * (1 + high * 0.35));
        b.shade.material.opacity = 0.85 / (1 + high * 0.3);
      },

      player(i, dt, state) {
        const p = stage.bodies[i], shade = shades[i];
        p.update(dt, state);
        shade.position.x = state.x;
        shade.position.z = state.z;
        shade.material.opacity = 0.62 / (1 + p.lift * 2.5);
      },

      eye(i, dt, me, ball, meet) {
        const k = seats.indexOf(i), c = stage.cameras[k], e = eyes[k], s = i === 0 ? 1 : -1;
        if (!c) return;
        const x = meet ? (me.x * 0.45 + meet.x * 0.5) * s : me.x * s * FOLLOW + (players[i].left ? -ASIDE : ASIDE), z = clamp(me.z * s + view.back, FIRST_Z, LAST_Z);
        // A lob leaves the picture at the top: the eye goes up with it, as a camera at a real match does.
        const half = c.fov * Math.PI / 360, high = ball && ball.z * s < e.z - 2 ? Math.atan2(ball.y - view.y, e.z - ball.z * s) - (view.pitch + half * 0.8) : 0, up = clamp(high, 0, 0.5);
        const glide = (v, to, rate) => (e.set ? v + (to - v) * (1 - Math.exp(-dt * rate)) : to);
        e.x = glide(e.x, x, 4.5);
        e.z = glide(e.z, z, 3);
        e.up = glide(e.up, up, up > e.up ? 8 : 3);
        e.set = true;
        c.position.set(e.x, view.y, e.z);
        c.rotation.set(view.pitch + e.up, e.x * 0.025, 0, 'YXZ');
      },

      cut() { for (const p of stage.bodies) p.cut(); for (const e of eyes) e.set = false; stage.fx.trail(false); },

      /** warm: the figures' meshes stay as they were put, so that both have been on the chip before play. */
      render(wide, warm) {
        const { renderer, scene } = app, w = box.clientWidth, h = box.clientHeight;
        if (wide && split) {
          // Both cameras stand in the same place then. One picture costs half of what two halves do.
          const c = stage.cameras[0];
          c.updateWorldMatrix(true, false);
          c.matrixWorld.decompose(whole.position, whole.quaternion, whole.scale);
          whole.fov = c.fov;
          whole.updateProjectionMatrix();
          whole.updateMatrixWorld();
          for (const b of stage.bodies) b.detail(whole);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
          renderer.render(scene, whole);
          clearOf(whole, 0);
          stage.board.render(renderer, 0, 0, 0, w, h);
          return;
        }
        const part = w / seats.length;
        renderer.setScissorTest(split);
        stage.cameras.forEach((c, k) => {
          if (!warm) { c.updateWorldMatrix(true, false); for (const b of stage.bodies) b.detail(c); }
          renderer.setViewport(k * part, 0, part, h);
          renderer.setScissor(k * part, 0, part, h);
          renderer.render(scene, c);
          clearOf(c, k);
          stage.board.render(renderer, k, k * part, 0, part, h);
        });
      },

      close() {
        if (closed) return;
        closed = true;
        if (!building) free();                               // else the build stops at its next step and frees it
      },
    });
  }

  window.SH_TENNIS_STAGE = { createStage };
})();
