// Midnight Runner: puts the picture together. Every part is a file of its own beside this one; none of them knows
// another. kit (0-kit.js) is the light, the haze, the bend and the hour they share.
(function () {
  'use strict';

  function createRunnerWorld(THREE, { scene, renderer, camera, laneW, length }) {
    const kit = window.SH_RUNNER_KIT.create(THREE, { scene, renderer, camera, laneW, length });
    const sky = window.SH_RUNNER_SKY.create(THREE, kit), street = window.SH_RUNNER_STREET.create(THREE, kit);
    const places = [];
    for (const d of kit.districts) {
      const part = window.SH_RUNNER_DISTRICTS[d.id];
      if (part && d.from < length + 200) { const p = part.build(THREE, kit, [d.from, d.to]) || {}; places.push({ from: d.from, to: d.to, p }); }
    }
    const things = window.SH_RUNNER_THINGS.create(THREE, kit), fx = window.SH_RUNNER_FX.create(THREE, kit), hud = window.SH_RUNNER_HUD.create(THREE, kit);
    let distance = 0;
    return {
      kit, things, fx, hud,
      /** What happens in the race (race.js: on(what, runner, item)), told to every part of the picture. */
      on(what, r, it) { street.on?.(what, r, it); things.on?.(what, r, it); fx.on(what, r, it); hud.on(what, r, it); },
      warm(on) { kit.warm(on); for (const p of [sky, street, things, fx, hud]) p.warm?.(on); for (const q of places) q.p.warm?.(on); if (!on) kit.update(0, distance); },
      /** Metres run so far: the city, the hour and the bends follow from it. */
      jump(at) { distance = at; },
      update(dt, dz, sim) {
        distance += dz;
        kit.setTime(sim.race.distance / sim.race.length);
        kit.update(dt, distance);
        sky.update(dt, sim); street.update(dt, sim); things.update?.(dt, sim); fx.update(dt, sim); hud.update(dt, sim);
        for (let i = 0; i < places.length; i++) { const q = places[i]; if (q.p.update && q.from < distance + kit.SEE && q.to > distance - kit.FRONT) q.p.update(dt, sim); }
      },
      dispose() { hud.dispose(); fx.dispose?.(); kit.dispose(); },
    };
  }

  window.SH_RUNNER_WORLD = { createRunnerWorld };
})();
