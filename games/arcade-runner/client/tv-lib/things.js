// Midnight Runner: what the runners meet on the road. Pooled: made before the race, shown and hidden after that.
(function () {
  'use strict';
  const { ROOF, TRUCK, RAMP, HEIGHT, LANE_W } = window.SH_RUNNER_RACE;
  const COLOR = { barrier: '#ff8a3c', wall: '#d2437f', slider: '#facc15', barrel: '#ff7a2c', trampoline: '#4ade80', gem: '#35c5ff', beam: '#fb7185' };
  const POOL = { barrier: 16, truck: 18, ramp: 10, wall: 16, slider: 8, barrel: 12, trampoline: 8, gem: 44, letter: 5, beam: 10, tram: 4, power: 4, finish: 1 };

  function create(THREE, kit) {
    const w = LANE_W * 0.8, shapes = {}, pools = {}, solid = kit.thingMat({ both: true });
    const one = f => { const s = kit.shape(); f(s); return s.geometry(); };
    for (const k of ['barrier', 'wall', 'slider', 'barrel']) shapes[k] = one(s => s.box(w, HEIGHT[k], 0.6, 0, k === 'barrel' ? -0.55 : 0, 0, COLOR[k]));
    shapes.truck = one(s => s.box(w, ROOF, TRUCK, 0, 0, -TRUCK / 2, '#3f86ee', { top: '#bfe0ff' }));
    shapes.tram = one(s => s.box(w, 3.4, 16, 0, 0, -8, '#e04a4a', { top: '#ffd9c0' }));
    shapes.ramp = one(s => s.quad([[-w / 2, 0.03, 0], [w / 2, 0.03, 0], [-w / 2, ROOF, -RAMP], [w / 2, ROOF, -RAMP]], '#facc15'));
    shapes.trampoline = one(s => s.box(w, 0.35, 2, 0, 0, 0, COLOR.trampoline));
    shapes.beam = one(s => { s.box(w, 0.7, 0.5, 0, 1.45, 0, COLOR.beam); for (const k of [-1, 1]) s.box(0.14, 2.1, 0.14, k * w / 2, 0, 0, '#8d93b8'); });
    shapes.gem = one(s => s.ball(0.5, 0, 0, 0, COLOR.gem, { detail: 0, squash: 1.25 }));
    shapes.letter = one(s => s.box(1.1, 1.7, 0.2, 0, -0.85, 0, '#facc15'));
    shapes.power = one(s => s.ball(0.7, 0, 0, 0, '#a78bfa', { detail: 1 }));
    shapes.finish = one(s => { for (const k of [-1, 1]) s.box(0.6, 7, 0.6, k * (kit.HALF + 0.8), 0, 0, '#facc15'); s.box(kit.HALF * 2 + 2, 1.8, 0.4, 0, 5, 0, '#0b1530'); });
    function make(kind) { const m = kit.thing(shapes[kind], { material: solid }); m.visible = false; return m; }
    for (const kind in shapes) pools[kind] = Array.from({ length: POOL[kind] }, () => make(kind));
    return {
      POOL,
      /** The picture of one item: it.type, it.idx (letters 0..4), it.power ('shield' | 'jet' | 'magnet'), it.len, it.id */
      take(it) { const m = pools[it.type].pop() || make(it.type); m.visible = true; m.rotation.set(0, 0, 0); return m; },
      give(type, m) { m.visible = false; pools[type].push(m); },
      /** Every frame. z > 0: it has reached the runners. t: seconds. */
      place(it, z, t, dt) {
        const m = it.mesh;
        m.visible = it.active;
        // What is tall and behind the runners would stand right in front of the camera: it sinks away.
        const tall = it.type === 'wall' || it.type === 'beam' || it.type === 'tram' || it.type === 'finish';
        const y = it.type === 'barrel' ? 0.55 : tall ? -Math.max(0, z - (it.len || 0) - 0.8) * 1.6 : it.y;
        m.position.set(it.x ?? it.lane * LANE_W, y, z);
        if (it.type === 'gem' || it.type === 'power') m.rotation.y += dt * 2.6;
        else if (it.type === 'letter') m.rotation.y = Math.sin(t * 2.6 + it.id) * 0.5;
        else if (it.rolls && it.type === 'barrel') m.rotation.x += dt * 16;
      },
      on(what, r, it) {}, update(dt, sim) {},
      warm(on) { for (const kind in pools) for (const m of pools[kind]) m.visible = on; },
    };
  }
  window.SH_RUNNER_THINGS = { create };
})();
