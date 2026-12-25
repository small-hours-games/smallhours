// Small Hours Racing: everything written on the TV. Place, lap, speed, drift bar and calls in each
// player's picture; the track map, the line-up before the start and the board after the finish.
// update() comes ten times a second: it changes the page only where a value changed and reads no sizes.
// Nothing glides between two updates: a transition that is started again ten times a second never ends,
// and then the browser works out all styles on every frame. The bars have cells, so their steps look meant.
(function () {
  'use strict';

  const TOP_KMH = 240, OVERTAKE_S = 2.5, SLIP_S = 8, CELLS = 5, DOT_GAP = 10.4, BOARD_S = 1.4, LOGO = '/images/smallhours-logo.svg';
  /** The colours of the drift sparks (fx.js), a little lighter: they are read against the road. */
  const TIER = ['#cbe7ff', '#38a0ff', '#ffb02e', '#ff5c8d'];
  const LOUD = {
    3: ['count', '#fb7185'], 2: ['count', '#facc15'], 1: ['count', '#38bdf8'], 'GO!': ['count', '#4ade80'],
    'Nice drift!': ['pop', TIER[1]], 'Great drift!': ['pop', TIER[2]], 'Super drift!': ['pop', TIER[3]],
    'Last lap!': ['big', '#facc15'], 'Overtake!': ['side', '#4ade80'], 'Slipstream!': ['soft', '#cbe7ff'],
  };
  const MOVES = {
    count: [[{ transform: 'scale(2.1)', opacity: 0 }, { transform: 'scale(0.92)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1 }], 380],
    pop: [[{ transform: 'scale(0.4) rotate(-7deg)', opacity: 0 }, { transform: 'scale(1.14) rotate(2deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }], 300],
    big: [[{ transform: 'translateY(-60%) scale(0.6)', opacity: 0 }, { transform: 'translateY(6%) scale(1.1)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], 420],
    side: [[{ transform: 'translateX(-28%) skewX(-14deg)', opacity: 0 }, { transform: 'translateX(2%) skewX(4deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 320],
    soft: [[{ transform: 'translateY(30%)', opacity: 0 }, { transform: 'none', opacity: 0.9 }], 260],
    jump: [[{ transform: 'scale(1)' }, { transform: 'scale(1.38)', offset: 0.35 }, { transform: 'scale(1)' }], 340],
    rise: [[{ transform: 'translateY(9%) scale(0.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], 420],
    leave: [[{ opacity: 1 }, { opacity: 0 }], 180],
  };

  const suffix = n => ['', 'st', 'nd', 'rd'][n] || 'th';
  const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const tenths = s => Math.round(s * 10);      // gaps are taken between the times as written, so they add up
  const clockTime = s => { const t = tenths(s); return `${Math.floor(t / 600)}:${String(Math.floor(t % 600 / 10)).padStart(2, '0')}.${t % 10}`; };

  /** The track as an SVG line in a 100 x 100 box, and where a point of the world is in it (0..100). */
  function mapShape(samples) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of samples) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); }
    const k = 84 / Math.max(b - a, d - c, 1), mx = (a + b) / 2, mz = (c + d) / 2;
    // Seen from above with the start driving up the screen: +x is to the left there.
    const at = (x, z) => [50 - (x - mx) * k, 50 - (z - mz) * k];
    const step = Math.max(1, Math.floor(samples.length / 160));
    let line = '';
    for (let i = 0; i < samples.length; i += step) line += `${line ? 'L' : 'M'}${at(samples[i].x, samples[i].z).map(v => v.toFixed(1)).join(' ')}`;
    return { line: line + 'Z', at };
  }

  /** People close together on the map stand side by side across the road, so that everybody sees their own dot.
   *  spots: [{ x, y, nx, ny }], the place on the map and the direction across the road there. How far they move
   *  apart grows smoothly as they get closer, and the first player always keeps to the same side: no jumping.
   *  keep(p) may hold a dot on the map's plate. */
  function fanOut(spots, gap, keep) {
    const out = spots.map(p => [p.x, p.y]);
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i], b = spots[j], push = clamp(1.6 - Math.hypot(a.x - b.x, a.y - b.y) / gap) * gap / 2;
      out[i][0] -= a.nx * push; out[i][1] -= a.ny * push;
      out[j][0] += a.nx * push; out[j][1] += a.ny * push;
    }
    // In a bend "across the road" is not the same for everybody: whoever is still too close is pushed apart.
    for (let k = 0; k < 12; k++) {
      if (keep) out.forEach(keep);
      for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
        const dx = out[j][0] - out[i][0], dy = out[j][1] - out[i][1], d = Math.hypot(dx, dy), push = (gap * 0.92 - d) / 2;
        if (push <= 0 || d < 0.001) continue;
        out[i][0] -= dx / d * push; out[i][1] -= dy / d * push;
        out[j][0] += dx / d * push; out[j][1] += dy / d * push;
      }
    }
    if (keep) out.forEach(keep);
    return out;
  }

  /** Holds a dot on the plate: a disc in the middle of four pictures, otherwise a square. */
  function onDisc(p) {
    const x = p[0] - 50, y = p[1] - 50, d = Math.hypot(x, y);
    if (d > 55) { p[0] = 50 + x / d * 55; p[1] = 50 + y / d * 55; }
  }
  function onSquare(p) { p[0] = Math.max(2, Math.min(98, p[0])); p[1] = Math.max(2, Math.min(98, p[1])); }

  /** A bar moves in whole cells, and shows its first cell as soon as there is something in it. */
  const cells = (v, n) => Math.max(0, Math.ceil(clamp(v) * n - 0.001)) / n;

  /** How full the three parts of the drift bar are, 0..1 each. */
  const fills = (charge, tiers) => tiers.map((t, i) => clamp((charge - (tiers[i - 1] || 0)) / (t - (tiers[i - 1] || 0))));

  /** The board's rows, best first. Cars that are still driving have no time. */
  function resultRows(race) {
    const order = race.cars.slice().sort((a, b) => a.place - b.place), first = order.find(c => c.finished);
    return order.map(car => ({ id: car.id, place: car.place, time: car.finished || 0, best: car.bestLap || 0, gap: car.finished ? (tenths(car.finished) - tenths(first.finished)) / 10 : 0 }));
  }

  function html(cls, parent, text) {
    const e = document.createElement('div');
    e.className = cls;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  function picture(cls, parent, src) {
    const e = document.createElement('img');
    e.className = cls; e.alt = '';
    if (src) e.src = src;
    parent.appendChild(e);
    return e;
  }
  /** Writes only what is new. The last value is kept here, so the page is never read. */
  const kept = new WeakMap();
  function fresh(e, key, v) {
    let was = kept.get(e);
    if (!was) kept.set(e, was = {});
    if (was[key] === v) return false;
    was[key] = v;
    return true;
  }
  const put = (e, v) => { if (fresh(e, 'text', v)) { e.textContent = v; return true; } return false; };
  const mark = (e, key, v) => { if (fresh(e, 'd-' + key, v)) e.dataset[key] = v; };
  const style = (e, key, v) => { if (fresh(e, key, v)) e.style[key] = v; };
  const paint = (e, v) => { if (fresh(e, '--car', v)) e.style.setProperty('--car', v); };
  const play = (e, name) => e.animate?.(MOVES[name][0], { duration: MOVES[name][1], easing: 'ease-out' });

  /** areas: each player's part of the screen [left, bottom, width, height] 0..1. colorOf(car) is the car's paint. */
  function create({ box, race, people, areas, nameOf, colorOf }) {
    const n = people.length, cars = window.SH_RACE_CARS, tiers = window.SH_RACE_CAR?.DRIFT?.tiers || [0.9, 2, 3.4];
    const now = () => performance.now() / 1000;
    const fullCount = race.countdown, root = html('rc-all', box);
    let lined = false, off = false, boardAt = 0, board = null, gone = false, beat = 0;

    // Every car has its own paint, so the paint tells which car it is.
    const specOf = car => { const c = colorOf?.(car); return cars?.LIST?.find(s => s.color === c) || null; };
    const paintOf = car => '#' + (Number(colorOf?.(car) ?? 0xf8fafc) >>> 0).toString(16).padStart(6, '0').slice(-6);
    const photos = {};
    function photo(car) {
      const id = specOf(car)?.id;
      if (!id || typeof cars.thumb !== 'function') return '';
      if (photos[id] === undefined) {
        let svg = '';
        try { svg = cars.thumb(id) || ''; } catch { /* a car without a picture still has its colour */ }
        photos[id] = svg ? 'data:image/svg+xml,' + encodeURIComponent(svg) : '';
      }
      return photos[id];
    }
    const title = car => (car.bot ? specOf(car)?.name || 'Computer' : nameOf(car.id));
    /** Things that show a car: painted again when somebody picks another one. */
    const dressed = [];
    function dress(car, e, img, label) {
      const go = () => {
        const src = photo(car);
        paint(e, paintOf(car));
        if (img) { if (src && fresh(img, 'src', src)) img.src = src; style(img, 'visibility', src ? '' : 'hidden'); }
        if (label) put(label, title(car));
      };
      dressed.push(go);
      go();
    }

    const huds = people.map((car, i) => {
      const [l, b, w, h] = areas[i], el = html('rc-hud', root);
      Object.assign(el.style, { left: `${l * 100}%`, bottom: `${b * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      el.dataset.n = String(n);
      el.dataset.side = n > 1 && l > 0 ? 'right' : 'left';     // everything keeps to the outer edge
      const me = { car, el, until: 0, loud: 0, final: false, place: 0, overAt: 0, slipAt: 0, boostMost: 0, boostTier: 1, note: '' };

      const top = html('rc-top', el), first = html('rc-first', top), tag = html('rc-tag', first), img = picture('rc-thumb', tag), name = html('rc-name', tag);
      dress(car, el, img, name);
      me.lap = html('rc-lap', first);
      me.placeBox = html('rc-place', top);
      me.place1 = html('rc-num', me.placeBox); me.place2 = html('rc-nth', me.placeBox);

      const dial = html('rc-gauge', el), ring = html('rc-ring', dial);
      ring.innerHTML = '<svg viewBox="0 0 200 100"><path d="M10 100A90 90 0 0 1 190 100"/></svg>';
      me.sweep = html('rc-sweep', ring);
      me.sweep.innerHTML = '<svg viewBox="0 0 200 200"><path d="M10 100A90 90 0 0 0 190 100"/></svg>';
      me.speed = html('rc-speed', dial, '0'); html('rc-kmh', dial, 'km/h');
      me.dial = dial;

      me.bar = html('rc-drift', el);
      me.parts = tiers.map((_, k) => { const slot = html('rc-slot', me.bar), fill = html('rc-fill', slot); fill.style.background = TIER[k + 1]; return fill; });
      me.drain = html('rc-drain', me.bar);

      me.call = html('rc-call', el);
      me.noteBox = html('rc-note', el);

      // Before the start: who drives what, and what the phone still has to do.
      const card = me.card = html('rc-card', el);
      const big = picture('rc-card-car', card), who = html('rc-card-name', card), what = html('rc-card-model', card);
      const line = html('rc-card-line', card);
      me.icon = html('rc-icon', line); me.icon.innerHTML = '<svg viewBox="0 0 40 24"><rect x="2" y="2" width="36" height="20" rx="4"/><path d="M8 7v10"/></svg>';
      me.status = html('rc-status', line);
      dress(car, card, big, who);
      dressed.push(me.model = () => put(what, specOf(car)?.name || ''));
      me.model();
      return me;
    });
    if (n > 1) html('rc-split', root);
    if (n > 2) html('rc-split rc-across', root);

    // --- The map: one for everybody. Dots slide by transform, in percent of the map's own size.
    const over = html('rc-over', root);
    const spare = n === 3 ? html('rc-spare', over) : null;
    if (spare) picture('rc-logo', spare, LOGO);
    const shape = mapShape(race.track.samples), map = html('rc-map', spare || over);
    map.dataset.n = String(n);
    const s0 = race.track.samples[0], [sx, sy] = shape.at(s0.x, s0.z), tilt = Math.atan2(-s0.tz, -s0.tx) * 180 / Math.PI + 90;
    map.innerHTML = `<svg viewBox="0 0 100 100"><path class="rc-map-edge" d="${shape.line}"/><path class="rc-map-road" d="${shape.line}"/><path class="rc-map-start" d="M-4.5 0H4.5" transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)}) rotate(${tilt.toFixed(0)})"/></svg>`;
    const dots = [...race.cars.filter(c => !people.includes(c)), ...people].map(car => {
      const slide = html('rc-dot', map), dot = html('rc-dot-in', slide);
      if (people.includes(car)) dot.classList.add('rc-dot-me');
      dress(car, dot);
      return { car, slide };
    });
    const dotOf = people.map(car => dots.find(d => d.car === car)), spots = people.map(() => ({ x: 0, y: 0, nx: 1, ny: 0 }));
    const move = (d, x, y) => style(d.slide, 'transform', `translate(${x.toFixed(1)}%,${y.toFixed(1)}%)`);
    // --- With three players the fourth quarter also has the running order.
    const rows = spare ? race.cars.map(car => {
      const list = spare.querySelector('.rc-order') || html('rc-order', spare), row = html('rc-row', list);
      const num = html('rc-row-num', row), img = picture('rc-row-car', row), label = html('rc-row-name', row);
      if (people.includes(car)) row.classList.add('rc-row-me');
      dress(car, row, img, label);
      return { car, row, num };
    }) : [];

    /** The line-up stays until the countdown moves, or its first number is called. */
    function lineup() {
      const line = !off && race.phase === 'grid' && race.countdown >= fullCount && fullCount > 0.5;
      if (line === lined) return;
      lined = line;
      mark(root, 'lineup', String(line));
      if (line) huds.forEach(h => play(h.card, 'rise'));
    }
    function say(h, text, seconds, color) {
      const [kind, own] = LOUD[text] || [/ place$/.test(text) ? 'big' : 'pop', null];
      const again = put(h.call, text) || h.until === 0;
      style(h.call, 'color', own || color || '#ffffff');
      mark(h.call, 'kind', kind);
      style(h.call, 'opacity', '1');
      h.until = now() + seconds;
      h.loud = kind === 'side' || kind === 'soft' ? 0 : h.until;
      if (again) play(h.call, kind);
    }
    function hush(h) {
      h.until = 0;
      style(h.call, 'opacity', '0');
      play(h.call, 'leave');
    }

    const hud = {
      call(car, text, seconds, color) {
        const h = huds[people.indexOf(car)];
        if (!h || !text) return;
        if (LOUD[text]?.[0] === 'count') off = true;
        lineup();
        if (lined) {
          // The line-up is on: tv.js tells every frame what the phone should do.
          if (put(h.status, text)) mark(h.icon, 'turn', /left/i.test(text) ? 'left' : /right/i.test(text) ? 'right' : /^wait/i.test(text) ? 'ready' : 'hold');
          return;
        }
        if (h.final) return;                                   // its place stays on the screen
        if (seconds > 100) h.final = true;
        say(h, text, seconds, color);
      },

      update() {
        if (gone) return;
        const t = now();
        beat += 1;
        lineup();
        for (const h of huds) {
          const { car } = h, going = race.phase !== 'grid' && !car.finished;
          if (h.until && t > h.until) hush(h);
          mark(h.el, 'done', String(!!car.finished));

          if (car.place !== h.place) {
            const first = !h.place;
            h.place = car.place;
            put(h.place1, String(car.place)); put(h.place2, suffix(car.place));
            mark(h.placeBox, 'first', String(car.place === 1));
            if (!first) play(h.placeBox, 'jump');
          }
          const lap = Math.min(race.laps, car.lap + 1);
          if (put(h.lap, `Lap ${lap}/${race.laps}`) && lap > 1) play(h.lap, 'jump');
          mark(h.lap, 'last', String(lap === race.laps && race.laps > 1));

          // The number five times a second (it could not be read faster), the ring in steps of 2 degrees.
          const kmh = Math.abs(car.u) * 3.6;
          if (beat % 2) put(h.speed, String(Math.round(kmh)));
          style(h.sweep, 'transform', `rotate(${Math.round(clamp(kmh / TOP_KMH) * 90) * 2}deg)`);
          mark(h.dial, 'fast', String(car.boost > 0));

          const { charge, tier } = car.drift, boosting = car.boost > 0.02;
          if (boosting) h.boostMost = Math.max(h.boostMost, car.boost); else h.boostMost = 0;
          const full = fills(charge, tiers);
          h.parts.forEach((p, k) => style(p, 'transform', `scaleX(${boosting ? 0 : cells(full[k], CELLS)})`));
          style(h.drain, 'transform', `scaleX(${boosting ? cells(car.boost / h.boostMost, CELLS * 3).toFixed(3) : 0})`);
          if (boosting) style(h.drain, 'backgroundColor', TIER[h.boostTier]);
          mark(h.bar, 'on', String(going && (boosting || charge > 0.12)));
          mark(h.bar, 'tier', String(boosting ? h.boostTier : tier));

          const note = !going ? '' : car.wrong > 0.8 ? 'Wrong way' : car.away ? 'Computer is driving' : '';
          if (note !== h.note) {
            h.note = note;
            if (note) { put(h.noteBox, note); mark(h.noteBox, 'bad', String(note === 'Wrong way')); play(h.noteBox, 'pop'); }
            style(h.noteBox, 'opacity', note ? '1' : '0');
          }
        }
        for (const d of dots) {
          if (people.includes(d.car)) continue;
          const [x, y] = shape.at(d.car.x, d.car.z);
          move(d, x, y);
        }
        people.forEach((car, i) => {
          const p = race.track.samples[car.at] || s0, spot = spots[i];
          [spot.x, spot.y] = shape.at(car.x, car.z);
          spot.nx = -p.tz; spot.ny = p.tx;                     // across the road, as seen on the map
        });
        fanOut(spots, DOT_GAP, n === 4 ? onDisc : onSquare).forEach(([x, y], i) => move(dotOf[i], x, y));
        for (const r of rows) {
          if (!put(r.num, String(r.car.place))) continue;
          style(r.row, 'transform', `translateY(${(r.car.place - 1) * 100}%)`);
        }
        if (boardAt && t > boardAt) hud.results();
      },

      event(e, car) {
        const h = huds.find(x => x.car === car);
        if (e.type === 'boost' && h) { h.boostTier = e.tier || 1; h.boostMost = 0; }
        const t = now(), driving = h && race.phase !== 'grid' && !car.finished;
        // Said softly, and never over something else that is being said.
        if (e.type === 'overtake' && driving && t > h.overAt && t > h.loud) { h.overAt = t + OVERTAKE_S; say(h, 'Overtake!', 1); }
        if (e.type === 'slipstream' && driving && t > h.slipAt && !h.until) { h.slipAt = t + SLIP_S; say(h, 'Slipstream!', 0.9); }
        if (e.type !== 'finish') return;
        if (board) hud.results();                              // somebody else came in: fill in the time
        else if (people.every(c => c.finished)) boardAt = now() + BOARD_S;
      },

      /** The board. rows: [{ id, place, time, best, gap }] with times in seconds; left out, it is made from the race. */
      results(given) {
        if (gone) return;
        boardAt = 0;
        const list = given || resultRows(race), isNew = !board;
        if (isNew) {
          board = html('rc-board', over);
          mark(root, 'board', 'true');
        }
        board.textContent = '';
        picture('rc-logo', board, LOGO);
        html('rc-flag', board);
        const table = html('rc-table', board), head = html('rc-line-up rc-head', table);
        for (const s of ['', '', '', 'Time', 'Best lap', 'Gap']) html('', head, s);
        list.forEach((r, i) => {
          const car = r.car || race.cars.find(c => c.id === r.id);
          if (!car) return;
          const line = html('rc-line-up', table), place = r.place || i + 1;
          if (people.includes(car)) line.classList.add('rc-line-me');
          paint(line, paintOf(car));
          html('rc-b-place', line, String(place));
          const src = photo(car), img = picture('rc-b-car', line, src);
          if (!src) img.style.visibility = 'hidden';
          html('rc-b-name', line, title(car));
          html('rc-b-time', line, r.time ? clockTime(r.time) : race.over ? 'No time' : 'Driving');
          html('', line, r.best ? clockTime(r.best) : '-');
          html('', line, !r.time ? '-' : r.gap > 0 ? `+${r.gap.toFixed(1)}` : 'First');
          if (isNew) line.animate?.([{ transform: 'translateX(-6%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 120 + (list.length - i) * 90, easing: 'ease-out', fill: 'backwards' });
        });
        if (isNew) play(board, 'rise');
      },

      recolor() { for (const go of dressed) go(); },
      close() { gone = true; root.remove(); },
    };
    hud.update();
    return hud;
  }

  /** The screen while the race is being built. step() only moves the bar forward; the caller lets the browser draw. */
  function loading(box, mapName) {
    const el = html('rc-load', box), middle = html('rc-load-in', el);
    picture('rc-logo', middle, LOGO);
    html('rc-load-map', middle, mapName || '');
    const bar = html('rc-load-bar', html('rc-load-track', middle)), text = html('rc-load-text', middle, '');
    let full = 0;
    return {
      step(what, share) {
        if (what != null) put(text, what);
        if (Number.isFinite(share)) full = Math.max(full, clamp(share));
        style(bar, 'transform', `scaleX(${full.toFixed(3)})`);
      },
      done() { el.remove(); },
    };
  }

  window.SH_RACE_HUD = { create, loading, fanOut, onDisc, onSquare, cells, mapShape, fills, resultRows, clockTime };
})();
