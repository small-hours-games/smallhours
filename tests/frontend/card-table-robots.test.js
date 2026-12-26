// The robots at the shared TV card table: who reacts, how often they talk, and what they never say.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { AI_PERSONAS } from '../../src/engine/bots/personas.js';

const read = file => readFileSync(new URL('../../public/js/' + file, import.meta.url), 'utf8');

/** Just enough of an element: everything lies far apart, unless it is given a rect. */
class El {
  constructor(rect) {
    this.children = []; this.parentNode = null; this.style = {}; this.hidden = false; this.rect = rect; this.textContent = '';
    this.classList = { add() {} }; this.offsetWidth = 200; this.offsetHeight = 40; this.isConnected = true;
  }
  appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
  contains(c) { return this.children.includes(c); }
  closest() { return null; }
  setAttribute() {}
  querySelectorAll() { return []; }
  get firstChild() { return this.children[0] || null; }
  getBoundingClientRect() {
    const [x, y, w, h] = this.rect || [parseFloat(this.style.left) || 0, parseFloat(this.style.top) || 0, this.offsetWidth, this.offsetHeight];
    return { left: x, top: y, width: w, height: h, right: x + w, bottom: y + h };
  }
}

function table(ids, { cards = [] } = {}) {
  const context = {
    document: { createElement: () => new El() }, tcReducedMotion: () => true, setTimeout, clearTimeout, Date,
    SH: { aiPersona: id => (/^bot_/.test(id) ? AI_PERSONAS[id.slice(4) - 1] : null) },
    aiRobot: () => { const el = new El(); return { el, poses: [], pose(p) { this.poses.push(p); } }; },
  };
  context.window = context;
  runInNewContext(read('ai-stage.js') + '\n' + read('card-table-robots.js'), context);
  const el = new El([0, 0, 1600, 900]), air = new El([0, 0, 1600, 900]), seats = {};
  el.appendChild(air);
  ids.forEach((id, i) => {
    const x = 100 + i * 300;
    seats[id] = {
      id, el: new El([x, 100, 280, 200]), av: new El([x, 100, 70, 70]), who: new El([x + 50, 105, 130, 60]), face: new El(), marks: new El([0, 0, 0, 0]), note: new El(),
      groups: { hand: { children: cards.map(r => new El(r)) } }, at: { x: x + 140, y: 200, up: true, mirror: false },
    };
  });
  let over = false;
  const cast = context.SH.cardTableRobots({ air, face: () => 'x', seat: id => seats[id], order: () => ids, over: () => over });
  ids.forEach(id => cast.sit(seats[id]));
  return { cast, seats, air, SH: context.SH, end() { over = true; cast.stop(); }, said: () => air.children.filter(b => !b.hidden).map(b => b.textContent) };
}

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, 'random').mockReturnValue(0); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const last = s => s.rig.poses[s.rig.poses.length - 1];

describe('robots at the card table', () => {
  it('are glad when they win, the others are not, and all are calm again', () => {
    const t = table(['bot_1', 'bot_2', 'p1']);
    t.cast.react('win', 'bot_1', 'holdem');
    expect(last(t.seats.bot_1)).toMatchObject({ mood: 'calm', arm: 1 });
    expect(last(t.seats.bot_2)).toMatchObject({ mood: 'worried' });
    vi.advanceTimersByTime(400);
    expect(t.said()).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    expect(last(t.seats.bot_1).arm).toBeUndefined();
    expect(last(t.seats.bot_2).mood).toBe('calm');
    expect(t.said()).toEqual([]);
  });

  it('keep a poker face when they bet, check or fold', () => {
    const t = table(['bot_1', 'bot_2']);
    const before = t.seats.bot_1.rig.poses.length;
    ['raise', 'call', 'check', 'fold'].forEach(k => t.cast.react(k, 'bot_1', 'holdem'));
    expect(t.seats.bot_1.rig.poses.length).toBe(before);
  });

  it('do not talk all the time, and never say the same thing twice in a row', () => {
    const t = table(['bot_1', 'bot_2', 'bot_3', 'bot_5']);
    const lines = [];
    let was = '';
    for (let i = 0; i < 400; i++) {
      t.cast.react('pass', ['bot_1', 'bot_2', 'bot_3', 'bot_5'][i % 4], 'sjuan');
      vi.advanceTimersByTime(500);
      const s = t.said()[0] || '';
      if (s && s !== was) lines.push(s);
      was = s;
    }
    expect(lines.length).toBeGreaterThan(8);
    expect(lines.length).toBeLessThan(200 / 6.5 + 1);
    for (let i = 0; i < 40; i++) for (const id of ['bot_1', 'bot_4']) {
      const a = t.SH.aiStage.line(id, 'gin', 'knock'), b = t.SH.aiStage.line(id, 'gin', 'knock');
      expect(a === b && a !== null).toBe(false);
    }
  });

  it('look towards the one whose turn it is, and show dots only when they think for long', () => {
    const t = table(['bot_1', 'p1', 'bot_2']);
    t.cast.turn('p1');
    expect(t.seats.bot_1.rig.el.style.transform).toBe('rotate(8deg)');
    expect(t.seats.bot_2.rig.el.style.transform).toBe('rotate(-8deg)');
    vi.advanceTimersByTime(5000);
    expect(t.said()).toEqual([]);
    t.cast.turn('bot_1');
    vi.advanceTimersByTime(1100);
    expect(t.said()).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(t.said()).toEqual(['\u2022 \u2022 \u2022']);
    t.cast.turn('p1');
    expect(t.said()).toEqual([]);
  });

  it('say nothing rather than cover cards', () => {
    const free = table(['bot_1']);
    expect(free.cast.speak('bot_1', 'Hello')).toBe(true);
    const full = table(['bot_1'], { cards: [[0, 0, 1600, 900]] });
    expect(full.cast.speak('bot_1', 'Hello')).toBe(false);
    expect(full.said()).toEqual([]);
  });

  it('leave nothing behind at the end, and the winner goes on standing upright', () => {
    const t = table(['bot_1', 'p1']);
    t.cast.turn('p1');
    t.cast.react('gin', 'bot_1', 'gin');
    t.end();
    vi.advanceTimersByTime(5000);
    expect(t.air.children).toEqual([]);
    expect(t.seats.bot_1.rig.el.style.transform).toBe('');
  });

  it('have a short line for everything in every game, and none about their own hand', () => {
    const { SH } = table(['bot_1']);
    const kinds = {
      palace: ['burn', 'pickup', 'blind', 'out'], gin: ['draw', 'drawDiscard', 'knock', 'gin', 'undercut'],
      holdem: ['raise', 'call', 'check', 'fold', 'allin', 'win'], sjuan: ['play', 'pass', 'stuck', 'out'],
    };
    for (const p of AI_PERSONAS) for (const [game, list] of Object.entries(kinds)) for (const k of ['hello', ...list]) {
      const lines = SH.aiStage.linesFor(p, game, k);
      expect(lines.length, `${p.name} ${game} ${k}`).toBeGreaterThan(0);
      lines.forEach(s => {
        expect(s.length, s).toBeLessThan(50);
        if (['raise', 'call', 'check', 'drawDiscard', 'draw', 'pass', 'play'].includes(k)) expect(s).not.toMatch(/my (hand|sequence|set|pair)|\b(pair|ace|king|queen|jack|flush|straight|hearts|spades|clubs|diamonds|bluff)\b/i);
      });
    }
  });
});
