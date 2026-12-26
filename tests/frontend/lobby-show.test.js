// The live show in the lobby: the beat map, the words, the moves, the Board Crash and the shell around them.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
const kit = { SH: {} };
runInNewContext(['avatars.js', 'avatar-3d.js', 'toon-3d.js', 'show-robots.js', 'lobby-lyrics.js', 'lobby-singer.js', 'robot-dance.js', 'lobby-stage.js', 'lobby-show.js'].map(f => read('js/' + f)).join('\n'), kit);
const stage = kit.SH.lobbyStage;
const singer = kit.SH.lobbySinger;
const words = kit.SH.lobbyLyrics;
const map = JSON.parse(read('shows/looks-good-to-me.json'));
const { lines } = JSON.parse(read('shows/looks-good-to-me.lyrics.json'));
const SONG = 'Looks-good-to-me-remix.mp3';
const at = t => kit.songLocate(map, t);
const text = line => line?.words.map(w => w[1]).join(' ');
const CAST = Object.keys(stage.CAST);

describe('lobby stage rendering', () => {
  it.each([
    ['TV', '?tv=1', '', 1, false],
    ['Android WebView', '', 'Android', 1, false],
    ['desktop', '', '', 2, true],
  ])('sets the pixel ratio and antialiasing for %s', (_, search, userAgent, ratio, antialias) => {
    let resize;
    const ctx = {
      SH: { ...kit.SH }, location: { search }, navigator: { userAgent },
      window: { addEventListener: (name, fn) => { if (name === 'resize') resize = fn; } },
    };
    runInNewContext(read('js/stage-3d.js') + '\n' + read('js/lobby-stage.js'), ctx);
    class WebGLRenderer {
      constructor(options) { this.options = options; this.domElement = {}; }
      setClearColor() {}
      setPixelRatio(value) { this.ratio = value; }
      setSize(w, h) { this.domElement = { width: w * this.ratio, height: h * this.ratio }; }
    }
    const bar = { clientWidth: 1280, clientHeight: 130, appendChild() {} };
    const show = ctx.SH.lobbyStage.create({ ...THREE, WebGLRenderer }, bar, { map });
    expect(show.renderer.options.antialias).toBe(antialias);
    expect(show.pixels()).toBe(1280 * 130 * ratio ** 2);
    bar.clientWidth = 1920;
    bar.clientHeight = 194;
    resize();
    expect(show.pixels()).toBe(1920 * 194 * ratio ** 2);
  });
});

// As much of a page as the show touches.
class El {
  constructor(tag = 'div', cls = '') {
    Object.assign(this, { tag, kids: [], style: { setProperty() {} }, dataset: {}, names: new Set(cls.split(' ').filter(Boolean)), offsetLeft: 0, offsetWidth: 100, own: '' });
    const names = this.names;
    this.classList = {
      add: (...n) => n.forEach(x => names.add(x)), remove: (...n) => n.forEach(x => names.delete(x)), contains: n => names.has(n),
      toggle: (n, on = !names.has(n)) => { if (on) names.add(n); else names.delete(n); },
    };
  }
  get className() { return [...this.names].join(' '); }
  set className(v) { this.names.clear(); v.split(' ').filter(Boolean).forEach(n => this.names.add(n)); }
  get textContent() { return this.own + this.kids.map(k => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(v) { this.kids = []; this.own = v; }
  append(...k) { this.kids.push(...k); }
  prepend(...k) { this.kids.unshift(...k); }
  setAttribute() {}
  addEventListener() {}
  remove() {}
  getBoundingClientRect() { return { top: 800, bottom: 1000, left: 0, right: 500, height: 130 }; }
  all(cls) { return this.kids.flatMap(k => (typeof k === 'string' ? [] : [...(k.names.has(cls) ? [k] : []), ...k.all(cls)])); }
}
function page() {
  const body = new El('body');
  const last = q => q.split(' ').at(-1).slice(1);
  return { body, documentElement: new El('html'), createElement: t => new El(t), getElementById: () => null,
    querySelector: q => body.all(last(q))[0] || null, querySelectorAll: q => body.all(last(q)) };
}

describe('Looks Good To Me beat map', () => {
  it('has every beat in order, about half a second apart', () => {
    const b = map.beats;
    expect(b.length).toBeGreaterThan(500);
    for (let i = 1; i < b.length; i++) {
      expect(b[i] - b[i - 1]).toBeGreaterThan(0.44);
      expect(b[i] - b[i - 1]).toBeLessThan(0.56);
    }
    expect(b[b.length - 1]).toBeLessThan(map.duration);
  });

  it('drops at 0:20 on a downbeat, with one bar described per four beats', () => {
    expect(map.dropTime).toBeGreaterThan(19.9);
    expect(map.dropTime).toBeLessThan(20.2);
    expect((map.dropBeat - map.firstBar) % 4).toBe(0);
    expect(Math.abs(map.beats[map.dropBeat] - map.dropTime)).toBeLessThan(0.08);
    expect(map.bars.length).toBe(map.energy.length);
    expect(map.bars.length).toBeGreaterThanOrEqual(Math.floor((map.beats.length - map.firstBar) / 4));
    expect(map.bars).toMatch(/^[dgb]+$/);
  });

  it('belongs to a song that is in the lobby playlist', () => {
    for (const [file, url] of Object.entries(kit.LOBBY_SHOWS).map(([f, x]) => [f, x.map])) {
      expect(existsSync(new URL('../../music/lobby/' + file, import.meta.url))).toBe(true);
      expect(existsSync(new URL('../../public' + url, import.meta.url))).toBe(true);
    }
  });
});

describe('finding the beat', () => {
  const beats = [0, 0.5, 1, 1.5, 2];
  it('returns the beat at or before a time, with or without a hint', () => {
    expect(kit.songBeatIndex(beats, -0.1)).toBe(-1);
    expect(kit.songBeatIndex(beats, 0.75)).toBe(1);
    expect(kit.songBeatIndex(beats, 0.75, 1)).toBe(1);
    expect(kit.songBeatIndex(beats, 1.2, 1)).toBe(2);
    expect(kit.songBeatIndex(beats, 1.9, 0)).toBe(3);
    expect(kit.songBeatIndex(beats, 5)).toBe(4);
  });
});

describe('the words of the song', () => {
  it('are in order, one line at a time, inside the song', () => {
    lines.forEach((l, i) => {
      const times = l.words.map(w => w[0]);
      expect([...times].sort((a, b) => a - b), text(l)).toEqual(times);
      expect(l.end).toBeGreaterThan(times.at(-1));
      if (i) expect(times[0], text(l)).toBeGreaterThanOrEqual(lines[i - 1].end);
      expect(['singer', 'nova', 'glitch', 'byte', 'turbo', 'all']).toContain(l.who);
    });
    expect(lines.at(-1).end).toBeLessThan(map.duration);
  });

  it('start when they are sung: she comes in just after the drop, not six seconds later', () => {
    const shown = t => text(words.lineAt(lines, t));
    expect(shown(20.5)).toBe('Hey team');
    expect(shown(23)).toBe('Quick one before the weekend');
    expect(shown(25.5)).toBeUndefined();
    expect(shown(47)).toBe('I guess that makes me second or worse');
    expect(shown(108)).toBe('And I’m going to sleep');
    expect(shown(271.9)).toBe('And I’m going to sleep');
    expect(shown(10)).toBeUndefined();
  });

  it('sing the three choruses with the same timing', () => {
    // Seconds from "Let's ship it" to "on their feet": the choruses are the same tune. The last one
    // comes later than its first lines suggest, because "on earth" makes them longer.
    const start = (word, after) => lines.flatMap(l => l.words).find(w => w[0] > after && w[1] === word)[0];
    const gap = from => start('feet', from) - start('ship', from);
    expect(gap(166)).toBeCloseTo(gap(91), 0);
    expect(gap(250)).toBeCloseTo(gap(166), 0);
    expect(start('Friday', 250) - start('Friday', 166)).toBeCloseTo(85.9, 0);   // the same sound, 85.9 s later
  });

  it('light up word by word, and move her mouth only while something is sung', () => {
    const line = words.lineAt(lines, 23);
    expect([22.3, 22.8, 23.3, 24].map(t => words.wordsSung(line, t))).toEqual([0, 1, 3, 5]);
    expect(words.mouthAt(null, 25.5)).toBe(0);
    expect(words.mouthAt(line, 22.2)).toBe(0);
    let most = 0;
    for (let t = line.words[0][0]; t < line.end; t += 0.02) {
      const m = words.mouthAt(line, t);
      expect(m).toBeGreaterThan(0);
      expect(m).toBeLessThanOrEqual(1);
      most = Math.max(most, m);
    }
    expect(most).toBeGreaterThan(0.9);
  });

  it('move her lips with the voice: open on what is sung, shut in the pauses', () => {
    const { mouth } = JSON.parse(read('shows/looks-good-to-me.lyrics.json'));
    expect(mouth.open.length / mouth.rate).toBeGreaterThan(284);
    expect(mouth.wide).toHaveLength(mouth.open.length);
    const lips = t => words.lipsAt(words.lineAt(lines, t), t, mouth).open;
    const least = (from, to) => { let m = 1; for (let t = from; t < to; t += 0.01) m = Math.min(m, lips(t)); return m; };
    const most = (from, to) => { let m = 0; for (let t = from; t < to; t += 0.01) m = Math.max(m, lips(t)); return m; };
    // Nearly every word opens her mouth, close to when it is sung.
    const all = lines.flatMap(l => l.words.map((w, i) => [w[0], l.words[i + 1]?.[0] ?? l.end]));
    const mute = all.filter(([from, to]) => most(from - 0.1, Math.min(to, from + 0.35)) < 0.25);
    expect(mute.length / all.length).toBeLessThan(0.05);
    // And it closes: a guess per word would never shut within a line.
    expect(lines.filter(l => l.words.length > 5 && least(l.words[0][0] + 0.1, l.words.at(-1)[0]) < 0.12).length).toBeGreaterThan(20);
    expect(lips(25.6)).toBe(0);
    expect(words.lipsAt(words.lineAt(lines, 23), 23, null).open).toBeGreaterThan(0);   // a song without a voice track
  });

  it('are drawn as text, ‘Everybody’ by name, and only change when a word does', () => {
    kit.document = page();
    const el = new El();
    const lyrics = words.create(el);
    const lit = () => el.all('lyrics-words')[0].kids.filter(k => k instanceof El).map(k => k.className);
    const line = { who: 'all', words: [[1, 'We'], [2, '<b>don’t</b>']], end: 3 };
    lyrics.update(line, 1.1);
    expect(el.textContent).toBe('EverybodyWe <b>don’t</b>');
    expect(lit()).toEqual(['now', '']);
    lyrics.update(line, 2.5);
    expect(lit()).toEqual(['sung', 'now']);
    lyrics.update(null, 3);
    expect(el.classList.contains('on')).toBe(false);
  });
});

describe('the cast', () => {
  it('never strikes a broken pose, in the whole song', () => {
    const bad = [];
    for (let t = 0; t < 289; t += 0.11) {
      const loc = at(t);
      for (const who of CAST) {
        const o = stage.pose(loc, who, { talk: t % 2 < 1 ? 1 : 0 });
        if (!Object.values(o).every(Number.isFinite) || o.y < 0 || Math.abs(o.x) > 0.9) bad.push(`${who} at ${t.toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('changes steps every two bars, never the same twice in a row, and uses them all', () => {
    const steps = Array.from({ length: 70 }, (_, k) => stage.stepOf(k * 2));
    for (let i = 1; i < steps.length; i++) expect(steps[i], `bar ${i * 2}`).not.toBe(steps[i - 1]);
    expect(new Set(steps).size).toBe(stage.STEPS);
    expect(stage.stepOf(4)).toBe(stage.stepOf(5));
  });

  it('flows through its own steps without a stop or a snap', () => {
    const joints = ['aL', 'aR', 'sL', 'sR', 'eL', 'eR', 'fL', 'fR', 'hL', 'hR', 'kL', 'kR', 'lean', 'twist', 'squash'], rough = [], still = [];
    for (const who of ['nova', 'byte', 'turbo']) {
      let last = null, way = [];
      for (let t = 21; t < 280; t += 1 / 60) {
        const loc = at(t);
        if (loc.kind !== 'g' || loc.riser) { last = null; way = []; continue; }
        const o = { ...stage.pose(loc, who) };
        if (last) {
          const d = Math.hypot(...joints.map(k => o[k] - last[k]));
          if (d > 0.7) rough.push(`${who} ${t.toFixed(2)} ${d.toFixed(2)}`);
          way.push(d);
          if (way.length > 8) way.shift();
          if (way.length === 8 && way.reduce((a, b) => a + b) < 0.08) still.push(`${who} ${t.toFixed(2)}`);
        }
        last = o;
      }
    }
    expect(rough).toEqual([]);
    expect(still).toEqual([]);
  });

  it('stands almost still with reduced motion', () => {
    for (let t = 21; t < 60; t += 0.3) {
      const o = stage.pose(at(t), 'turbo', { reduced: true });
      expect(o.y).toBe(0);
      expect(Math.abs(o.lean)).toBeLessThanOrEqual(0.05);
    }
  });

});

describe('the singer', () => {
  const at60 = (from, to, each) => { for (let t = from; t < to; t += 1 / 60) each(singer.pose(at(t)), t); };

  it('falls in on the drop with a somersault, and lands on her feet', () => {
    expect(singer.pose(at(10)).show).toBe(0);
    expect(singer.pose(at(map.dropTime - 0.3)).y).toBeGreaterThan(1);
    const landed = singer.pose(at(map.dropTime + 0.02));
    expect(landed.y).toBeLessThan(0.1);
    expect(Math.abs(Math.sin(singer.pose(at(map.dropTime - 0.005)).flip))).toBeLessThan(0.1);
  });

  const BARS = map.bars, LAND = (map.dropBeat - map.firstBar) / 4;
  const names = (from, to) => Array.from({ length: to - from }, (_, i) => singer.moveOf(BARS, from + i).name);

  const nameOf = set => set.map(m => m.name), FIRST = nameOf(singer.ROUTINE), SECOND = nameOf(singer.SECOND);
  const drops = [...BARS.matchAll(/d+/g)].map(run => names(run.index, run.index + run[0].length));

  it('dances both dances in a long drop: the first from the top, then the second', () => {
    const long = drops.filter(d => d.length >= 12);
    expect(long.length).toBe(2);
    for (const d of long) {
      expect(d.slice(0, 8)).toEqual(FIRST);
      expect(d.slice(8, 12)).toEqual(SECOND.slice(0, 4));
      expect(d.slice(-2)).toEqual(['hairWhip', 'turnAway']);
    }
  });

  it('takes turns between the dances in the other drops, and ends each with its own finale', () => {
    const others = drops.filter(d => d.length < 12);
    others.forEach((d, i) => {
      const set = i % 2 ? SECOND : FIRST;
      expect(d.every(name => set.includes(name))).toBe(true);
      if (d.length >= 6) expect(d.slice(-2)).toEqual(set.slice(-2));
    });
    // Short drops do not all begin alike.
    expect(new Set(others.filter(d => d.length < 6).map(d => d[0])).size).toBeGreaterThan(2);
  });

  it('uses every move in the song, and never the same one in two bars of a drop', () => {
    expect(new Set(names(LAND, BARS.length))).toEqual(new Set([...FIRST, ...SECOND, ...nameOf(singer.GROOVE), ...nameOf(singer.CALM)]));
    for (const d of drops) d.forEach((name, i) => { if (i) expect(name).not.toBe(d[i - 1]); });
  });

  it('moves on the half-beat too in the pull and the hair whip', () => {
    const pose = (bar, beat) => { const i = map.firstBar + bar * 4 + Math.floor(beat); return singer.pose(at(map.beats[i] + (beat % 1 + 0.01) * (map.beats[i + 1] - map.beats[i]))); };
    const pull = LAND + names(LAND, BARS.length).indexOf('crossPull'), whip = LAND + names(LAND, BARS.length).indexOf('hairWhip');
    expect(pose(pull, 0.5).kL).toBeGreaterThan(pose(pull, 0).kL + 0.5);
    expect(Math.sign(pose(whip, 1).headZ)).toBe(-Math.sign(pose(whip, 1.5).headZ));
  });

  /** Plays her on the real model: each(parts, pose, t) with where her ankles and hips are. */
  const played = (from, to, each) => {
    const her = singer.create(THREE, new THREE.Scene()), v = () => new THREE.Vector3(), spots = { L: v(), R: v(), hips: v(), chest: v() };
    for (let t = from; t < to; t += 1 / 60) {
      const o = singer.pose(at(t));
      her.apply(o, 1 / 60, { mouth: 0 });
      her.group.updateMatrixWorld(true);
      her.parts.legL[2].getWorldPosition(spots.L); her.parts.legR[2].getWorldPosition(spots.R);
      her.parts.root.getWorldPosition(spots.hips); her.parts.armL[0].getWorldPosition(spots.chest).add(her.parts.armR[0].getWorldPosition(v())).multiplyScalar(0.5);
      each(spots, o, t);
    }
  };

  it('keeps her feet planted while her hips go from side to side', () => {
    const i = map.firstBar + 48 * 4;     // powerStance, in the long drop
    const seen = { L: [], R: [], hips: [] };
    played(map.beats[i] + 0.25, map.beats[i + 3], s => { for (const k in seen) seen[k].push(s[k].x); });
    const span = k => Math.max(...seen[k]) - Math.min(...seen[k]);
    expect(span('hips')).toBeGreaterThan(0.25);
    expect(span('L')).toBeLessThan(0.14);
    expect(span('R')).toBeLessThan(0.14);
  });

  it('moves her hips first and her chest after them', () => {
    const i = map.firstBar + 48 * 4, hips = [], chest = [];
    played(map.beats[i] - 0.3, map.beats[i + 3], (s, o) => { hips.push(o.hr); chest.push(o.twist); });
    const mean = a => a.reduce((x, y) => x + y) / a.length, mh = mean(hips), mc = mean(chest);
    const match = lag => { let sum = 0; for (let k = 20; k < hips.length - 20; k++) sum += (hips[k] - mh) * (chest[k + lag] - mc); return sum; };
    const best = Array.from({ length: 31 }, (_, k) => k - 15).reduce((a, b) => (match(b) > match(a) ? b : a));
    expect(best).toBeGreaterThan(2);
  });

  it.each([[LAND, 44], [44, 50], [50, 56], [70, 76]])('stands on the floor in every dance, and no foot jumps: bars %i to %i', (a, b) => {
    const bad = [];
    let last = null;
    played(map.beats[map.firstBar + a * 4] + 0.05, map.beats[map.firstBar + b * 4], (s, o, t) => {
      const low = Math.min(s.L.y, s.R.y);
      if (o.grip && last && last.grip && (low > 0.15 || low < 0.05)) bad.push(`floor ${low.toFixed(2)} ${t.toFixed(2)}`);
      if (last && o.y < 0.01 && !o.flip) for (const k of ['L', 'R']) if (Math.hypot(s[k].x - last[k].x, s[k].z - last[k].z) > 0.13) bad.push(`${k} ${t.toFixed(2)}`);
      last = { L: s.L.clone(), R: s.R.clone(), grip: o.grip };
    });
    expect(bad).toEqual([]);
  });

  const LIMBS = ['aL', 'sL', 'eL', 'fL', 'aR', 'sR', 'eR', 'fR', 'hL', 'kL', 'hR', 'kR', 'hip', 'twist', 'x'];
  const far = (a, b) => Math.hypot(...LIMBS.map(k => a[k] - b[k]));
  const beatTime = x => { const i = Math.floor(x); return map.beats[i] + (x - i) * (map.beats[i + 1] - map.beats[i]); };

  it('passes each pose of a move on its beat, with another one on the half-beat of a drop', () => {
    // powerStance: her arms and hips as the move has them, right on the beat.
    const bar = 48;
    expect(singer.moveOf(BARS, bar).name).toBe('powerStance');
    for (let n = 1; n < 4; n++) {
      const want = { ...singer.pose(at(10)), sway: 0 }, o = singer.pose(at(beatTime(map.firstBar + bar * 4 + n + 0.001)));
      singer.moveOf(BARS, bar)(want, n, bar % 4 < 2 ? 1 : -1);
      for (const k of ['aL', 'sL', 'aR', 'sR']) expect(o[k], `${k} on beat ${n}`).toBeCloseTo(want[k], 1);
      const half = singer.pose(at(beatTime(map.firstBar + bar * 4 + n + 0.5)));
      expect(half.kL + half.kR).toBeGreaterThan(o.kL + o.kR);      // down in the knees in between
    }
  });

  it('never stands still in a drop', () => {
    const still = [];
    let last = null, way = [];
    for (let t = map.dropTime + 0.1; t < map.beats.at(-6); t += 1 / 30) {
      const loc = at(t);
      if (loc.kind !== 'd') { last = null; way = []; continue; }
      const o = singer.pose(loc);
      way.push(last ? far(o, last) : 1);
      last = { ...o };
      if (way.length > 4) way.shift();
      if (way.reduce((a, b) => a + b) < 0.1) still.push(t.toFixed(2));
    }
    expect(still).toEqual([]);
  });

  it('lets her wrists trail behind her arms, a little', () => {
    let most = 0;
    at60(90, 110, o => { for (const k of ['vL', 'uL', 'vR', 'uR']) most = Math.max(most, Math.abs(o[k])); });
    expect(most).toBeGreaterThan(0.2);
    expect(most).toBeLessThanOrEqual(0.7);
  });

  it('opens a drop with a jump, but not the one she lands in', () => {
    const high = bar => { let y = 0; at60(Math.max(map.beats[bar * 4], map.dropTime + 0.02), map.beats[bar * 4 + 1], o => { y = Math.max(y, o.y); }); return y; };
    expect(high(17)).toBeGreaterThan(0.4);
    expect(high(40)).toBeGreaterThan(0.4);
    expect(high(LAND)).toBeLessThan(0.1);
  });

  it('flows from move to move: no part of her snaps, and she never unwinds after a flip', () => {
    const rough = [];
    let last = null;
    at60(map.dropTime + 0.1, map.beats.at(-1) - 0.1, (o, t) => {
      const loc = at(t), go = singer.moveOf(BARS, loc.bar).name, dance = !loc.riser && go !== 'flip' && !(singer.opens(loc) && loc.beatInBar < 2);
      if (dance && !(Math.abs(Math.sin(o.flip / 2)) < 0.001)) rough.push(`flip ${t.toFixed(2)}`);
      if (dance && last) for (const k of Object.keys(o)) if (!['turn', 'headY', 'shades', 'flip'].includes(k) && Math.abs(o[k] - last[k]) > 0.45) rough.push(`${k} ${t.toFixed(2)}`);
      last = dance ? { ...o } : null;
    });
    expect(rough).toEqual([]);
  });

  it('keeps both feet on the floor in the lunge', () => {
    let wide = 0;
    played(map.beats[41 * 4] - 0.3, map.beats[41 * 4] + 0.1, s => { wide = s.R.x - s.L.x; expect(Math.min(s.L.y, s.R.y)).toBeLessThan(0.1); });
    expect(wide).toBeGreaterThan(0.6);
  });

  it('is followed by the robots in a drop, half a beat later', () => {
    const len = map.beats[169] - map.beats[168];   // halo, bar 42: the arms open wide on the third beat
    const her = singer.pose(at(map.beats[170] + 0.1 * len)), nova = b => ({ ...stage.pose(at(map.beats[170] + b * len), 'nova') });
    expect(nova(0.6).aL).toBeCloseTo(her.aL, 1);
    expect(nova(0.6).kL).toBeGreaterThan(0);
    expect(nova(0.1).fL).toBeGreaterThan(nova(0.6).fL + 0.3);     // elbows still up over the head
  });

  it('never strikes a broken pose, sinks into the floor or leaves the middle of the bar', () => {
    const bad = [];
    at60(map.dropTime - 0.5, 289, (o, t) => {
      const reach = Math.max(singer.legReach(o, -1), singer.legReach(o, 1));
      if (!Object.values(o).every(Number.isFinite) || o.y < 0 || Math.abs(o.x) > 1.7 || reach < 0.3 || reach > 0.93) bad.push(t.toFixed(2));
    });
    expect(bad).toEqual([]);
  });

  it('moves without a jerk', () => {
    let last = null;
    const jerks = [];
    at60(map.dropTime + 0.1, 289, (o, t) => {
      if (last && Math.hypot(o.x - last.x, o.y - last.y) > 0.32) jerks.push(t.toFixed(2));
      last = { x: o.x, y: o.y };
    });
    expect(jerks).toEqual([]);
  });

  it('wears her shades in the drops only, and stands nearly still with reduced motion', () => {
    for (let t = 21; t < 280; t += 0.7) {
      const loc = at(t);
      if (!loc.riser) expect(singer.pose(loc).shades).toBe(loc.kind === 'd' ? 1 : 0);
      const calm = singer.pose(loc, { reduced: true });
      expect([calm.y, calm.x, calm.turn, calm.flip]).toEqual([0, 0, 0, 0]);
    }
  });

  it('has a ponytail that stays on her head and off the floor, whatever she does', () => {
    const scene = new THREE.Scene(), her = singer.create(THREE, scene);
    at60(map.dropTime, map.dropTime + 24, o => {
      her.apply(o, 1 / 60, { mouth: 0.5 });
      her.hair.forEach((p, i) => {
        if (!Number.isFinite(p.x + p.y + p.z) || p.y < 0.05) throw new Error('hair ' + i + ' at ' + p.toArray());
        if (i) expect(p.distanceTo(her.hair[i - 1])).toBeLessThan(0.45);
      });
    });
    let meshes = 0;
    scene.traverse(o => { if (o.isMesh) meshes += 1; });
    expect(meshes).toBeLessThanOrEqual(28);
  });
});

describe('Board Crash', () => {
  const home = who => stage.CAST[who];
  it('takes every robot from its own spot and brings it back, without a jump', () => {
    for (const who of stage.CREW) {
      let last = null;
      for (let u = -1; u < stage.CRASH.len; u += 1 / 60) {
        const o = stage.crash(u, who) || { x: home(who).x, y: 0, z: home(who).z, show: 1 };
        // Glitch teleports while it flickers; the others have to travel.
        if (last && who !== 'glitch') expect(Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z), `${who} at ${u.toFixed(2)}`).toBeLessThan(0.4);
        last = o;
      }
      const end = stage.crash(stage.CRASH.len - 0.01, who);
      if (end) expect(Math.hypot(end.x - home(who).x, end.z - home(who).z)).toBeLessThan(0.1);
      expect(stage.crash(stage.CRASH.len, who)).toBeNull();
    }
  });

  it('flies Turbo out of the bar, over the page and through the board, in one unbroken path', () => {
    const box = { sx: 870, sy: 90, size: 86, w: 1280, h: 720, cx: 625, top: 140, bottom: 690 };
    const { CRASH } = stage;
    expect(kit.rocketAt(CRASH.off - 0.01, box, stage)).toBeNull();
    expect(kit.rocketAt(CRASH.home, box, stage)).toBeNull();
    let last = null;
    for (let u = CRASH.off; u < CRASH.home; u += 1 / 60) {
      const r = kit.rocketAt(u, box, stage);
      expect(Object.values(r).every(Number.isFinite)).toBe(true);
      expect(r.x > 0 && r.x < box.w && r.y > 0 && r.y < box.h, `on screen at ${u.toFixed(2)}`).toBe(true);
      if (last) expect(Math.hypot(r.x - last.x, r.y - last.y), `jump at ${u.toFixed(2)}`).toBeLessThan(60);
      last = r;
    }
    for (const u of [CRASH.off, CRASH.home - 0.001]) {
      const r = kit.rocketAt(u, box, stage);
      expect(Math.hypot(r.x - box.sx, r.y - box.sy)).toBeLessThan(2);
      expect(r.size).toBeCloseTo(box.size, 0);
      expect(Math.abs(Math.sin(r.rot * Math.PI / 180))).toBeLessThan(0.02);
    }
    // Each card goes as he passes it, from the top one down.
    for (let j = 0; j < 10; j++) {
      const r = kit.rocketAt(stage.cardHit(j, 10), box, stage), row = box.top + 50 + (j + 0.5) * 44;
      expect(Math.abs(r.y - row), `card ${j}`).toBeLessThan(120);
      expect(kit.crashCard(stage.cardHit(j, 10) - 0.01, j, 10, 700, { x: 0, y: 0 }, stage)).toBeNull();
      expect(stage.crash(stage.cardHit(j, 10), 'turbo').show).toBe(0);
    }
  });

  it('drops every game out of the screen and has each back in its place before the end', () => {
    for (const n of [1, 4, 10, 14]) {
      for (let j = 0; j < n; j++) {
        expect(kit.crashCard(0.5, j, n, 700, { x: 0, y: -200 }, stage)).toBeNull();
        expect(kit.crashCard(4, j, n, 700, { x: 0, y: -200 }, stage)).toMatchObject({ y: 700, op: 0 });
        expect(kit.crashCard(stage.CRASH.lastCard + 0.6, j, n, 700, { x: 0, y: -200 }, stage)).toBeNull();
      }
    }
  });
});

describe('the song clock', () => {
  it('runs smoothly although audio.currentTime moves in steps, and follows a jump', () => {
    const audio = { currentTime: 0, paused: false, playbackRate: 1 };
    const clock = kit.createSongClock(audio);
    let last = null, now = 1000;
    for (let i = 0; i < 600; i++, now += 1000 / 60) {
      audio.currentTime = Math.floor((now - 1000) / 200) * 0.2 + 30;
      const t = clock.now(now, 0);
      if (last != null && i > 5) { expect(t - last).toBeGreaterThan(0.008); expect(t - last).toBeLessThan(0.03); }
      expect(Math.abs(t - (30 + (now - 1000) / 1000))).toBeLessThan(0.05);
      last = t;
    }
    audio.currentTime = 100;
    expect(clock.now(now, 0)).toBeCloseTo(100, 1);
    expect(clock.now(now + 16, 0.15)).toBeCloseTo(99.87, 1);
  });
});

describe('the show in the lobby page', () => {
  let audio, frames, show, made, now, doc;
  const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 16; const run = frames; frames = []; run.forEach(f => f(now)); } };
  const settle = async () => { for (let n = 0; n < 3; n++) { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise(r => setTimeout(r, 2)); } };

  // The page's globals for the script, with a stage that only counts what it is asked to do.
  function boot({ no3d = false, steps = [] } = {}) {
    frames = []; now = 1000; made = [];
    doc = page();
    const board = new El('div', 'vote-panel');
    board.append(new El('div', 'lobby-game-option'), new El('div', 'lobby-game-option'));
    doc.body.append(board);
    audio = Object.assign(new EventTarget(), { currentTime: 206, paused: true, playbackRate: 1, currentSrc: 'http://tv/music/lobby/' + SONG, getAttribute: () => null });
    const create = () => {
      if (no3d) throw new Error('no WebGL');
      const s = { steps, render: vi.fn(), headOf: (who, out) => Object.assign(out, { x: 5, y: 5, r: 2, m: 50 }), portrait: vi.fn(), pixels: () => 1, renderer: { domElement: new EventTarget() } };
      // Like the real one: giving the WebGL context back fires the same event as losing it.
      s.dispose = vi.fn(() => { Promise.resolve().then(() => s.renderer.domElement.dispatchEvent(new Event('webglcontextlost'))); });
      made.push(s);
      return s;
    };
    const ctx = {
      SH: { loadThree: () => Promise.resolve({}), stage3d: {}, toon: {} }, document: doc,
      window: { matchMedia: () => ({ matches: false }), addEventListener() {}, innerHeight: 1080, innerWidth: 1920 },
      performance: { now: () => now }, getComputedStyle: () => ({ getPropertyValue: () => '1' }), console: { warn: vi.fn() },
      requestAnimationFrame: f => frames.push(f), cancelAnimationFrame: () => { frames = []; }, setTimeout, clearTimeout,
    };
    runInNewContext(['lobby-lyrics.js', 'lobby-singer.js', 'lobby-stage.js', 'lobby-show.js'].map(f => read('js/' + f)).join('\n'), ctx);
    ctx.SH.lobbyStage.create = create;
    show = ctx.createLobbyShow({ audio, fetch: url => Promise.resolve({ ok: true, json: () => Promise.resolve(url.includes('lyrics') ? { lines } : map) }) });
  }
  const play = async () => { audio.paused = false; audio.dispatchEvent(new Event('playing')); await settle(); };

  it('opens the lobby around the stage when the song plays, and puts it back when it is muted', async () => {
    boot();
    await play();
    step(3);
    expect(doc.body.classList.contains('lobby-live')).toBe(true);
    expect(made[0].render).toHaveBeenCalled();
    show.setMuted(true);
    step(60);
    expect(doc.body.classList.contains('lobby-live')).toBe(false);
    expect(made[0].dispose).toHaveBeenCalledTimes(1);
    expect(show.state().running).toBe(false);
  });

  it('opens only when everything is built, step by step', async () => {
    const steps = [vi.fn(), vi.fn(() => new Promise(() => {}))];
    boot({ steps });
    await play();
    step(3);
    await vi.waitFor(() => expect(steps[1]).toHaveBeenCalled(), { timeout: 2000 });
    step(3);
    expect(doc.body.classList.contains('lobby-live')).toBe(false);
    expect(made[0].render).not.toHaveBeenCalled();
    show.stop();
    expect(made[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('is gone at once when a game starts in the middle of the Board Crash, with the board intact', async () => {
    boot();
    audio.currentTime = 211;
    await play();
    step(5);
    const card = doc.querySelector('.lobby-game-option');
    expect(card.style.opacity).toBe('0.00');
    doc.body.classList.add('in-game');
    step(1);
    expect(made[0].dispose).toHaveBeenCalledTimes(1);
    expect(card.style.opacity).toBe('');
    expect(card.style.transform).toBe('');
    expect(doc.querySelector('.lobby-lyrics').classList.contains('on')).toBe(false);
  });

  it('comes back when the sound is turned on again', async () => {
    boot();
    await play();
    step(2);
    show.setMuted(true);
    step(60);
    await settle();
    show.setMuted(false);
    await settle();
    step(2);
    expect(show.state().stage).toBe(true);
  });

  it('gives up on 3D when the TV takes the graphics away', async () => {
    boot();
    await play();
    made[0].renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
    step(2);
    expect(doc.body.classList.contains('lobby-live')).toBe(false);
    expect(show.state()).toMatchObject({ running: true, stage: false });
  });

  it('starts again after a game, and only ever holds one stage', async () => {
    boot();
    await play();
    step(2);
    audio.paused = true; audio.dispatchEvent(new Event('pause'));
    step(5);
    await play();                       // back before it had faded out
    step(5);
    expect(made).toHaveLength(2);
    expect(made[0].dispose).toHaveBeenCalledTimes(1);
    expect(show.state()).toMatchObject({ running: true, stage: true, leaving: false });
  });

  it('keeps the normal lobby, with the words, on a TV without 3D', async () => {
    boot({ no3d: true });
    await play();
    step(3);
    expect(doc.body.classList.contains('lobby-live')).toBe(false);
    expect(doc.querySelector('.lobby-lyrics').textContent).toContain('passwords');
  });

  it('leaves other songs alone', async () => {
    boot();
    audio.currentSrc = 'http://tv/music/lobby/other.mp3';
    await play();
    expect(show.state().running).toBe(false);
  });
});

describe('the robots\u2019 dance to LGTM remix', () => {
  const lgtm = JSON.parse(read('shows/lgtm-remix.json')), dance = kit.SH.robotDance, beats = lgtm.beats;
  const [first, second] = lgtm.drops, END = beats.at(-1);
  const pose = (t, who = 'nova', ctx) => dance.pose(lgtm, kit.songLocate(lgtm, t), who, ctx);
  const bars = Array.from({ length: lgtm.bars.length }, (_, bar) => dance.moveOf(lgtm, bar)?.name);
  const JOINTS = ['hL', 'hR', 'kL', 'kR', 'wL', 'wR', 'aL', 'aR', 'sL', 'sR', 'eL', 'eR', 'fL', 'fR', 'lean', 'tip', 'twist', 'x', 'y'];
  const far = (a, b) => Math.hypot(...JOINTS.map(k => a[k] - b[k]), Math.sin((a.turn - b.turn) / 2));
  // Kicks as measured in the file, from both ends of the song.
  const KICKS = [17.338, 17.878, 18.408, 18.95, 19.48, 94.348, 94.87, 95.408, 95.936];

  it('has its beats on the kicks through the whole song, and both drops at the start of a bar', () => {
    for (const t of KICKS) expect(Math.min(...beats.map(b => Math.abs(b - t)))).toBeLessThan(0.02);
    expect(Math.abs(first.jump - 16.938)).toBeLessThan(0.02);
    expect(Math.abs(second.jump - 94.348)).toBeLessThan(0.02);
    expect([first.beat % 4, second.beat % 4]).toEqual([0, 0]);
    for (let i = 1; i < beats.length; i++) expect(Math.abs(beats[i] - beats[i - 1] - 60 / lgtm.bpm)).toBeLessThan(0.008);
    expect(lgtm.duration - END).toBeLessThan(0.6);
  });

  it('jumps forward on the first bass hit, not before, and is down on a beat', () => {
    for (const d of [first, second]) for (const who of dance.LINE) {
      expect(pose(d.jump - 0.01, who).y).toBeLessThan(0.01);
      expect(pose(d.jump - 0.01, who).z).toBeLessThan(-1);
      expect(pose(d.jump + 0.02, who).y).toBeGreaterThan(0.02);
      const { land } = dance.dropAt(lgtm, d.jump);
      expect(beats).toContain(land);
      expect(pose(land - 0.15, who).y).toBeGreaterThan(0.2);
      expect(pose(land + 0.001, who).y).toBeLessThan(0.02);
      expect(pose(land + 0.001, who).z).toBeCloseTo(dance.FRONT, 1);
    }
  });

  it('leaves the floor empty until the music drops, and then all three are there at once', () => {
    for (const who of dance.LINE) {
      for (const t of [0, 5, 16, first.jump - 0.001]) expect(pose(t, who).show).toBe(0);
      expect(pose(first.jump + 0.001, who).show).toBeGreaterThan(0.2);
      for (const t of [first.jump + 0.1, 17.34, 60, 90, 94.3, 170]) expect(pose(t, who).show).toBe(1);
      expect(pose(10, who, { reduced: true }).show).toBe(0);
      expect(pose(20, who, { reduced: true }).show).toBe(1);
    }
  });

  it('dances double time: a new pose on every half-beat, reached on time', () => {
    // The knees go up and down with the half-beats: in the running man they swap each time.
    const bar = bars.indexOf('runningMan');
    for (let n = 0; n < 8; n++) {
      const b = beats[bar * 4 + (n >> 1)], t = b + (n % 2) * (beats[bar * 4 + (n >> 1) + 1] - b) / 2;
      const up = n % 2 ? 'R' : 'L', o = pose(t), late = pose(t + 0.02), early = pose(t - 0.02);
      expect(o['h' + up], `half-beat ${n}`).toBeCloseTo(1.35, 1);
      if (n && n < 7) expect(o['h' + up]).toBeGreaterThan(Math.max(late['h' + up], early['h' + up]) - 0.02);
    }
  });

  it('never stands still, from the first beat to the last pose', () => {
    // The way travelled in an eighth of a second, so a swing that turns round counts as moving.
    const still = [], steps = [];
    let last = { ...pose(beats[0]) };
    for (let t = beats[0] + 0.03; t < beats.at(-5) + 0.12; t += 0.03) {
      const o = { ...pose(t) };
      steps.push(far(o, last));
      last = o;
      if (steps.length >= 4 && steps.slice(-4).reduce((a, b) => a + b) < 0.1) still.push(t.toFixed(2));
    }
    expect(still).toEqual([]);
  });

  it('dances wherever the bass is in, grooves elsewhere, and uses every move', () => {
    bars.forEach((name, bar) => expect(!!name).toBe(lgtm.bars[bar] === 'd'));
    expect(lgtm.bars.match(/d/g).length).toBeGreaterThan(60);
    expect(new Set(bars.filter(Boolean))).toEqual(new Set(dance.ROUTINE.map(m => m.name)));
    for (let bar = 1; bar < bars.length; bar++) if (bars[bar]) expect(bars[bar]).not.toBe(bars[bar - 1]);
  });

  it('moves all three together, in a line that stays clear of the logo', () => {
    for (let t = 0; t < beats.at(-6); t += 0.05) {
      const [a, b, c] = dance.LINE.map(who => ({ ...pose(t, who) }));
      for (const k of ['y', 'z', 'hL', 'kR', 'fL', 'turn']) { expect(b[k]).toBe(a[k]); expect(c[k]).toBe(a[k]); }
      expect(b.x - a.x).toBeCloseTo(dance.GAP, 6);
      expect(a.x).toBeGreaterThan(-0.45);
    }
    expect(pose(20, 'byte')).toBe(null);
  });

  it('never snaps, bends a knee backwards or sinks into the floor', () => {
    const rough = [];
    for (const who of dance.LINE) {
      let last = null;
      for (let t = 0; t < lgtm.duration; t += 1 / 60) {
        const o = { ...pose(t, who) };
        if (o.y < 0 || o.kL < 0 || o.kR < 0) rough.push(`${who} ${t.toFixed(2)}`);
        if (last) for (const k of Object.keys(o)) {
          const d = k === 'turn' ? Math.atan2(Math.sin(o[k] - last[k]), Math.cos(o[k] - last[k])) : o[k] - last[k];
          if (!Number.isFinite(d) || (k !== 'hop' && k !== 'show' && Math.abs(d) > 0.5)) rough.push(`${who} ${k} ${t.toFixed(2)} ${d.toFixed(2)}`);
        }
        last = o;
      }
    }
    expect(rough).toEqual([]);
  });

  it('only sways with reduced motion', () => {
    for (let t = 1; t < 170; t += 1.3) {
      const o = pose(t, 'glitch', { reduced: true });
      expect([o.x, o.y, o.z, o.turn]).toEqual([0, 0, 0, 0]);
    }
  });

  it('gives the robots knees, feet and elbows only when asked, so the games keep their light models', () => {
    for (const persona of ['Nova-7', 'Glitch', 'Turbo', 'Prof. Byte']) {
      const plain = kit.SH.toon.bake(THREE, kit.SH.aiRobotRig(THREE, persona)), bent = kit.SH.toon.bake(THREE, kit.SH.aiRobotRig(THREE, persona), { joints: true });
      expect(plain.kneeL).toBeUndefined();
      for (const part of ['kneeL', 'kneeR', 'footL', 'footR', 'elbowL', 'elbowR']) expect(bent[part].children.length, `${persona} ${part}`).toBeGreaterThan(0);
      expect(bent.kneeL.parent).toBe(bent.legL);
      expect(bent.footR.parent).toBe(bent.kneeR);
      if (persona === 'Prof. Byte') expect(bent.handR.parent).toBe(bent.elbowR);      // the hand with the glass, kept level
      // The same robot, only cut in more pieces.
      const size = b => new THREE.Box3().setFromObject(b.group).getSize(new THREE.Vector3());
      expect(size(bent).distanceTo(size(plain))).toBeLessThan(0.001);
    }
  });

  describe('in the lobby', () => {
    let doc, ctx, audio, show, made, frames, now, steps;
    const settle = () => new Promise(r => setTimeout(r));
    const step = n => { for (let i = 0; i < n; i++) { now += 16; frames.splice(0).forEach(f => f(now)); } };
    const seek = t => { audio.currentTime = t; audio.dispatchEvent(new Event('seeked')); step(2); };
    const small = () => doc.body.classList.contains('lobby-live-small');
    async function boot(t = 0, extra) {
      doc = page(); made = []; frames = []; now = 1000;
      const header = new El('header', 'studio-header');
      header.append(new El('img', 'brand-logo'));
      doc.body.append(header);
      if (extra) doc.body.append(extra);
      audio = Object.assign(new EventTarget(), { paused: true, playbackRate: 1, currentTime: t, currentSrc: 'http://tv/music/lobby/LGTM-remix.mp3', getAttribute: () => '' });
      const SH = { ...kit.SH, stage3d: {}, toon: {}, loadThree: () => Promise.resolve(THREE) };
      SH.lobbyStage = { ...stage, create: vi.fn(() => { const s = { steps: (steps = [vi.fn(), vi.fn(), vi.fn()]), renderer: { domElement: new EventTarget() }, render: vi.fn(), portrait: vi.fn(), headOf: () => null, pixels: () => 1, dispose: vi.fn() }; made.push(s); return s; }) };
      ctx = { SH, document: doc, window: { innerWidth: 1920, innerHeight: 1080, addEventListener() {} }, performance: { now: () => now }, console, getComputedStyle: () => ({ getPropertyValue: () => '1' }),
        requestAnimationFrame: f => frames.push(f), cancelAnimationFrame: () => { frames.length = 0; }, setTimeout, clearTimeout };
      runInNewContext(read('js/lobby-show.js'), ctx);
      show = ctx.createLobbyShow({ audio, fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(lgtm) }) });
      audio.paused = false; audio.dispatchEvent(new Event('playing'));
      await settle();
    }

    const built = () => vi.waitFor(() => expect(steps.every(f => f.mock.calls.length === 1)).toBe(true), { timeout: 3000 }).then(settle);

    it('gets ready unseen, opens for the first drop and stays open until the song ends', async () => {
      await boot();
      expect(steps[1]).not.toHaveBeenCalled();                  // one step at a time
      seek(13); await built(); await settle();
      seek(16.3);
      expect(small()).toBe(false);
      expect(made[0].render).not.toHaveBeenCalled();
      expect(doc.body.classList.contains('lobby-small-ready')).toBe(true);
      for (const t of [16.6, 16.95, 60, 92, 130, 172]) { seek(t); expect(small(), `at ${t}`).toBe(true); }
      expect(made).toHaveLength(1);
      expect(made[0].render.mock.calls.length).toBeGreaterThan(8);
      audio.dispatchEvent(new Event('ended'));
      step(2);
      expect(small()).toBe(false);                              // slides shut, then goes
      step(60);
      expect(doc.body.classList.contains('lobby-small-ready')).toBe(false);
      expect(made[0].dispose).toHaveBeenCalledTimes(1);
    });

    it('lets a running card duel finish before it builds, and allows no new one', async () => {
      const duel = new El('div', 'mascot-duel-stage is-active');
      await boot(0, duel);
      expect(made).toHaveLength(0);
      expect(doc.body.classList.contains('lobby-duel-rest')).toBe(true);
      duel.classList.remove('is-active');
      await vi.waitFor(() => expect(made).toHaveLength(1), { timeout: 2000 });
      audio.dispatchEvent(new Event('ended')); step(60);
      expect(doc.body.classList.contains('lobby-duel-rest')).toBe(false);
    });

    it('never opens half built, also when the song is joined after the drop', async () => {
      await boot(30);
      step(2);
      expect(small()).toBe(false);
      await built(); await settle(); await settle();
      step(2);
      expect(small()).toBe(true);
    });

    it('is gone at once when a game starts', async () => {
      await boot(30);
      step(2);
      doc.body.classList.add('in-game');
      step(1);
      expect(made[0].dispose).toHaveBeenCalledTimes(1);
      expect(doc.body.classList.contains('lobby-live')).toBe(false);
      expect(doc.body.classList.contains('lobby-live-small')).toBe(false);
    });
  });
});

describe('AI robot rigs', () => {
  const rk = {};
  runInNewContext(readFileSync(new URL('../../public/js/ai-robots.js', import.meta.url), 'utf8'), rk);
  it('has a rig for every entrance style, with the parts that move', () => {
    const svg = rk.AI_ROBOT_SVG;
    expect(Object.keys(svg).sort()).toEqual(['boot', 'dizzy', 'glitch', 'zoom']);
    expect(typeof rk.aiRobot).toBe('function');
    expect(svg.boot).toContain('data-part="legL"');
    expect(svg.zoom).toContain('data-part="flame"');
    expect(svg.dizzy).toContain('data-part="brain"');
    for (const k of Object.keys(svg)) {
      expect(svg[k]).toContain('data-part="calm"');
      expect(svg[k]).toContain('data-part="worried"');
      expect(svg[k]).toContain('<defs>');
    }
  });
  it('namespaces <defs> gradient IDs uniquely per mounted robot instance', () => {
    const a = rk._aiRobotsUniqueSvg(rk.AI_ROBOT_SVG.boot);
    const b = rk._aiRobotsUniqueSvg(rk.AI_ROBOT_SVG.boot);
    const idsA = [...a.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const idsB = [...b.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    expect(idsA.length).toBeGreaterThan(2);
    expect(idsA.some(id => idsB.includes(id))).toBe(false);
    for (const id of idsA) expect(a).toContain(`url(#${id})`);
  });
});

describe('the 3D robots', () => {
  it('maps show poses onto finite 3D limb, head, facing and flame transforms without allocating', () => {
    const scratch = {};
    for (const kind of ['boot', 'glitch', 'dizzy', 'zoom']) {
      const right = kit.tbsBot3dPose(kind, { step: 0.25, wheel: 90, boost: 1, tilt: 12, arm: 0.9, look: 15, jitter: 1, mood: 'worried', flip: 1 }, scratch);
      expect(right).toBe(scratch);
      for (const [k, v] of Object.entries(right)) {
        if (k === 'worried') expect(v).toBe(true);
        else expect(Number.isFinite(v), `${kind}.${k}`).toBe(true);
      }
      expect(right.bodyRy).toBeGreaterThan(0);
      expect(right.armLRz).toBeLessThan(-1);
      expect(right.armRRz).toBeGreaterThan(1);

      const left = kit.tbsBot3dPose(kind, { flip: -1, look: -15, mood: 'calm', boost: 0 });
      expect(left.bodyRy).toBeLessThan(0);
      expect(left.headRy).toBeLessThan(0);
      expect(left.worried).toBe(false);
    }

    const idleZoom = kit.tbsBot3dPose('zoom', { boost: 0 });
    const fullZoom = kit.tbsBot3dPose('zoom', { boost: 1 });
    expect(fullZoom.flameScale).toBeGreaterThan(idleZoom.flameScale);
    expect(fullZoom.bodyY).toBeGreaterThan(idleZoom.bodyY);
    expect(fullZoom.shadowOp).toBeLessThan(idleZoom.shadowOp);
  });

  it('builds the detailed 3D PBR models for Nova-7, Glitch, Prof. Byte (with martini, standing), and Turbo', () => {
    const countMeshes = group => {
      let meshes = 0;
      let standardMats = 0;
      group.traverse(o => {
        if (o.isMesh) {
          meshes++;
          if (o.material && o.material.type === 'MeshStandardMaterial') standardMats++;
        }
      });
      return { meshes, standardMats };
    };

    const nova = kit.tbsCreateNova7(THREE);
    const glitch = kit.tbsCreateGlitch(THREE);
    const byte = kit.tbsCreateProfByte(THREE);
    const turbo = kit.tbsCreateTurbo(THREE);

    // Every character is a multi-part PBR model with articulated joints and dynamic pose handler.
    for (const rig of [nova, glitch, byte, turbo]) {
      const stats = countMeshes(rig.group);
      expect(stats.meshes).toBeGreaterThan(25);
      expect(stats.standardMats).toBeGreaterThan(15);
      expect(rig.head).toBeTruthy();
      expect(rig.legL).toBeTruthy();
      expect(rig.legR).toBeTruthy();
      expect(rig.armL).toBeTruthy();
      expect(rig.armR).toBeTruthy();
      expect(typeof rig.applyPose).toBe('function');
    }
    expect(turbo.flame).toBeTruthy();
    expect(turbo.flame.children.length).toBeGreaterThanOrEqual(4); // 3 plasma cones + halo sprite
  });
});
