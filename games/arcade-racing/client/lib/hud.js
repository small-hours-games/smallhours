// Small Hours Racing: what is written on the TV: place, lap, speed, calls, and the track map.
(function () {
  'use strict';

  const nth = n => n + (['', 'st', 'nd', 'rd'][n] || 'th');
  function html(cls, parent, text) {
    const e = document.createElement('div');
    e.className = cls;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  const put = (e, v) => { if (e.textContent !== v) e.textContent = v; };

  /** areas: each player's part of the screen [left, bottom, width, height] 0..1. update() comes ten times a second. */
  function create({ box, race, people, areas, nameOf }) {
    const now = () => performance.now() / 1000;
    const huds = people.map((car, i) => {
      const [l, b, w, h] = areas[i], el = html('rc-hud', box);
      Object.assign(el.style, { left: `${l * 100}%`, bottom: `${b * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      el.dataset.small = String(people.length > 2);
      const top = html('rc-top', el), low = html('rc-low', el);
      return { place: html('rc-place', top), lap: html('rc-lap', top), name: html('rc-name', low, nameOf(car.id)), speed: html('rc-speed', low), call: html('rc-call', el), until: 0 };
    });
    if (people.length === 3) html('rc-spare', box, 'Small Hours Racing');
    if (people.length > 1) html('rc-split', box);
    if (people.length > 2) html('rc-split rc-across', box);

    const hud = {
      call(car, text, seconds, color) {
        const h = huds[people.indexOf(car)];
        if (!h) return;
        put(h.call, text);
        h.call.style.color = color || '#fff';
        h.until = now() + seconds;
      },
      update() {
        people.forEach((car, i) => {
          const h = huds[i];
          put(h.speed, `${Math.round(Math.abs(car.u) * 3.6)}`);
          if (h.until && now() > h.until) { h.until = 0; put(h.call, ''); }
          if (car.wrong > 0.8) hud.call(car, 'Wrong way', 0.3, '#fb7185');
          if (car.away && !car.finished) hud.call(car, 'Computer is driving', 0.3);
          put(h.place, nth(car.place));
          put(h.lap, `Lap ${Math.min(race.laps, car.lap + 1)}/${race.laps}`);
        });
      },
      event() {},
      recolor() {},
      close() {},
    };
    return hud;
  }

  window.SH_RACE_HUD = { create };
})();
