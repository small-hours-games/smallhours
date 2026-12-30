// Small Hours Racing on the phone: choosing a car, and the small pictures (maps, steering wheel, lights).
(function () {
  'use strict';

  const ANSWER_S = 1.2;          // the TV tells every half second which car it has us in
  const TAKEN_S = 8;             // this long the arrows jump over a car somebody else has
  const FAN = ['#38bdf8', '#a78bfa', '#fb7185', '#facc15'];

  /**
   * The car this player asks for and what the TV says about it. cars: [{ id, name }], times in seconds.
   * step(1 or -1, now) asks for the next car; told(id, now) is the TV's answer, true when something changed.
   */
  function createGarage(cars, saved) {
    const known = id => cars.some(c => c.id === id), taken = new Map();
    const g = { car: known(saved) ? saved : null, wish: known(saved) ? saved : null, note: '' };   // wish: what the player chose, for the next race
    let asked = null;
    g.step = (dir, now) => {
      const at = cars.findIndex(c => c.id === g.car), n = cars.length;
      for (let k = 1; k <= n; k++) {
        const id = cars[(((at < 0 && dir < 0 ? 0 : at) + dir * k) % n + n) % n].id;
        if (id === g.car || now - (taken.get(id) ?? -99) < TAKEN_S) continue;
        g.car = g.wish = id; g.note = ''; asked = now;
        return true;
      }
      return false;
    };
    g.told = (id, now) => {
      if (!known(id) || id === g.car) return false;
      if (g.car !== null) {
        if (asked === null) asked = now;           // the car from last time: the first word from the TV may be older than our wish
        if (now - asked < ANSWER_S) return false;
        taken.set(g.car, now);
        g.note = tr('{name} is taken', { name: cars.find(c => c.id === g.car).name });
      }
      g.car = id;
      return true;
    };
    /** The race is on: whatever the TV says is right. */
    g.settle = id => { if (!known(id) || id === g.car) return false; g.car = id; g.note = ''; return true; };
    return g;
  }

  /** The line of a map as an SVG path inside w x h, seen from above; tall maps are laid on their side. */
  function mapPath(points, w, h, room) {
    let P = points.map(p => [p[0], p[1]]);
    const span = j => { const v = P.map(p => p[j]); return [Math.min(...v), Math.max(...v)]; };
    let [x0, x1] = span(0), [y0, y1] = span(1);
    if ((y1 - y0 > x1 - x0) !== (h > w)) { P = P.map(p => [p[1], -p[0]]); [x0, x1] = span(0); [y0, y1] = span(1); }
    const k = Math.min((w - 2 * room) / (x1 - x0), (h - 2 * room) / (y1 - y0));
    P = P.map(p => [w / 2 + (p[0] - (x0 + x1) / 2) * k, h / 2 + (p[1] - (y0 + y1) / 2) * k]);
    const n = P.length, f = v => +v.toFixed(1), at = i => P[(i + n) % n];
    let d = `M${f(P[0][0])} ${f(P[0][1])}`;
    for (let i = 0; i < n; i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2);
      if (n > 60) d += `L${f(c[0])} ${f(c[1])}`;    // close enough together already
      else d += `C${[0, 1].map(j => f(b[j] + (c[j] - a[j]) / 6)).join(' ')} ${[0, 1].map(j => f(c[j] - (e[j] - b[j]) / 6)).join(' ')} ${f(c[0])} ${f(c[1])}`;
    }
    return { d: d + 'Z', start: [f(P[0][0]), f(P[0][1])] };
  }

  const LOOKS = {
    coast: { ground: '#8fd694', road: '#475569', line: '#fff', art: '<path d="M0 44C22 36 40 52 62 45S92 47 100 40V60H0Z" fill="#fde68a"/><path d="M0 50C22 42 40 57 62 50S92 52 100 46V60H0Z" fill="#38bdf8"/>', sky: '<circle cx="90" cy="9" r="6" fill="#facc15"/>' },
    city: { ground: '#1e1b4b', road: '#fb7185', line: '#fff', art: '<path d="M0 60V40h9v-9h11v14h8V34h10v26M60 60V42h9V30h12v11h8v-7h11v26" fill="#3b2f7f"/><path d="M12 35h3M12 40h3M31 39h3M72 35h4M72 41h4M92 40h3" stroke="#facc15" stroke-width="2"/>', sky: '<circle cx="50" cy="8" r="4.5" fill="#fef3c7"/>' },
    snow: { ground: '#dbeafe', road: '#64748b', line: '#fff', art: '<path d="M0 60 20 26 34 46 54 14 78 48 88 34 100 50V60Z" fill="#a5b8ea"/><path d="M20 26l-7 12 6-2 4 3 4-3ZM54 14 43 32l7-3 5 4 5-4 5 1Z" fill="#fff"/>' },
    plain: { ground: '#cbd5e1', road: '#475569', line: '#fff', art: '' },
  };
  const pictures = {};
  /** A small picture of a map, or of "any map" for 'random'. */
  function mapPicture(id, map) {
    if (pictures[id]) return pictures[id];
    // The ground stretches to fill any box; the track keeps its shape in the middle.
    const layers = (ground, front) => `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:block;width:100%"><svg viewBox="0 0 100 60" width="100%" height="100%" preserveAspectRatio="none">${ground}</svg><svg viewBox="0 0 100 60" width="100%" height="100%">${front}</svg></svg>`;
    if (id === 'random' || !map) {
      return (pictures[id] = layers('<rect width="100" height="60" fill="#1c3266"/>', `${FAN.map((c, i) => `<rect x="39" y="11" width="22" height="33" rx="4" fill="${c}" stroke="#0b1530" stroke-width="2" transform="rotate(${i * 17 - 25.5} 50 62)"/>`).join('')}<text x="50" y="40" text-anchor="middle" font-family="Fredoka, system-ui, sans-serif" font-weight="700" font-size="30" fill="#fff" stroke="#0b1530" stroke-width="5" paint-order="stroke">?</text>`));
    }
    const look = LOOKS[id] || LOOKS.plain, { d, start } = mapPath(map.points, 100, 60, 8);
    return (pictures[id] = layers(`<rect width="100" height="60" fill="${look.ground}"/>${look.art}`, `${look.sky || ''}<g fill="none" stroke-linejoin="round"><path d="${d}" stroke="#0b1530" stroke-width="7"/><path d="${d}" stroke="${look.road}" stroke-width="4.4"/><path d="${d}" stroke="${look.line}" stroke-width=".9" stroke-dasharray="2.4 2.4"/></g><circle cx="${start[0]}" cy="${start[1]}" r="3.6" fill="#facc15" stroke="#0b1530" stroke-width="1.6"/>`));
  }

  const mark = FAN.map((c, i) => `<rect x="21" y="10" width="22" height="36" rx="5" fill="${c}" stroke="#0b1530" stroke-width="2.5" transform="rotate(${[-24, -8, 8, 24][i]} 32 62)"/>`).join('') + '<g transform="rotate(24 32 62)"><circle cx="31" cy="26" r="7" fill="#0b1530"/><circle cx="34.3" cy="23.2" r="5.9" fill="#facc15"/></g>';
  /** The steering wheel; the parts in the car's colour take it from currentColor. */
  const wheelSvg = () => '<svg viewBox="0 0 200 200" aria-hidden="true"><g fill="none">'
    + '<circle cx="100" cy="100" r="86" stroke="#050b1c" stroke-width="28"/><circle cx="100" cy="100" r="86" stroke="#2c3a5e" stroke-width="21"/>'
    + '<path d="M25.5 57A86 86 0 0 0 25.5 143M174.5 57A86 86 0 0 1 174.5 143" stroke="currentColor" stroke-width="21"/>'
    + '<path d="M37 47A82 82 0 0 1 163 47" stroke="#fff" stroke-opacity=".28" stroke-width="4" stroke-linecap="round"/>'
    + '</g>'
    + '<path d="M22 88h52v28H22ZM126 88h52v28h-52ZM86 124h28l-4 56H90Z" fill="#050b1c"/><path d="M24 92h54v18H24ZM122 92h54v18h-54ZM90 122h20l-3 54H93Z" fill="#aebbd4"/><path d="M24 92h54v6H24ZM122 92h54v6h-54Z" fill="#eef3fb"/>'
    + '<path d="M93 3h14v23H93Z" fill="#facc15"/><circle cx="100" cy="100" r="43" fill="#050b1c"/><circle cx="100" cy="100" r="38" fill="currentColor"/><circle cx="100" cy="100" r="32" fill="#13234a"/>'
    + `<g transform="translate(70 67.5)">${mark}</g></svg>`;

  const REVS = 9, TIERS = 3;
  /** Around the wheel: rev lights over it, three drift lights under it. */
  function lightsSvg() {
    const arc = (a, b, cls) => { const p = d => { const r = d * Math.PI / 180; return `${(100 + Math.sin(r) * 93).toFixed(1)} ${(100 - Math.cos(r) * 93).toFixed(1)}`; }; return `<path class="${cls}" d="M${p(a)}A93 93 0 0 1 ${p(b)}"/>`; };
    let out = '';
    for (let i = 0; i < REVS; i++) out += arc(-99 + i * 22, -99 + i * 22 + 17, `rc-rev${i > 6 ? ' is-red' : i > 4 ? ' is-gold' : ''}`);
    for (let i = TIERS - 1; i >= 0; i--) out += arc(131 + i * 34, 131 + i * 34 + 29, `rc-tier is-${TIERS - i}`);
    return `<svg viewBox="0 0 200 200" fill="none" aria-hidden="true">${out}</svg>`;
  }

  window.SH_RACE_DASH = { createGarage, mapPath, mapPicture, wheelSvg, lightsSvg, REVS };
})();
