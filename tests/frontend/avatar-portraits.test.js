// SH.avatarSvg shows a character's portrait (public/characters/portraits), and the drawn badge when there is none.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { AVATAR_POOL } from '../../src/session/room.js';
import { AI_PERSONAS } from '../../src/engine/bots/personas.js';

const source = readFileSync(new URL('../../public/js/avatars.js', import.meta.url), 'utf8');
const file = id => new URL(`../../public/characters/portraits/${id}.webp`, import.meta.url);
const everyone = [...AVATAR_POOL, ...AI_PERSONAS.map(p => p.avatar)];
afterEach(() => vi.useRealTimers());

/** A page whose network answers when the test says so. on: the <svg>s in the document. */
function page() {
  const asked = [], on = [];
  const context = {
    SH: {}, setTimeout, clearTimeout, Date, Promise,
    document: { createElement: () => ({ getContext: () => undefined }), querySelectorAll: q => on.filter(el => q === `svg[data-avatar="${el.id}"]`) },
    fetch: url => new Promise((done, no) => asked.push({ url, ok: () => done({ ok: true, blob: async () => url }), missing: () => done({ ok: false }), broken: no })),
    FileReader: class { readAsDataURL(b) { this.result = 'data:' + b; this.onload(); } },
    Image: class { set src(v) { this.url = v; queueMicrotask(() => this.onload()); } },
  };
  runInNewContext(source, context);
  return { SH: context.SH, asked, on, settle: async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); } };
}
const isDrawn = svg => svg.includes('radialGradient'), hasPortrait = svg => svg.includes('<image ');

describe('avatar portraits', () => {
  it('has a small see-through picture and a disc for every avatar and robot', () => {
    const { SH } = page();
    for (const avatar of everyone) {
      const meta = SH.avatarMeta(avatar);
      expect(meta.disc, meta.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(existsSync(file(meta.id)), meta.id).toBe(true);
      const b = readFileSync(file(meta.id));
      expect(b.length, meta.id).toBeLessThan(14000);
      expect(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 16)).toBe('RIFFWEBPVP8X');
      expect(b[20] & 16, meta.id + ' is see-through').toBe(16);
      expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([192, 192]);
    }
    expect(readdirSync(new URL('.', file('fox'))).length).toBe(new Set(everyone).size);
  });

  it('asks for nothing until an avatar is shown, then once for that one', () => {
    const { SH, asked } = page();
    expect(asked).toHaveLength(0);
    SH.avatarSvg('🦊'); SH.avatarSvg('🦊', { size: 38 });
    expect(asked.map(a => a.url)).toEqual(['/characters/portraits/fox.webp']);
  });

  it('shows the disc at first and the portrait when it is here, also in what is on the page already', async () => {
    const { SH, asked, on, settle } = page();
    const first = SH.avatarSvg('🦊', { size: 38, className: 'big' }), el = { id: 'fox', innerHTML: '' };
    on.push(el);
    expect(first).toMatch(/^<svg width="38" height="38" class="big"/);
    expect(first).toContain('aria-label="Fox"');
    expect(isDrawn(first) || hasPortrait(first)).toBe(false);
    asked[0].ok(); await settle();
    expect(hasPortrait(el.innerHTML)).toBe(true);
    expect(hasPortrait(SH.avatarSvg('🦊'))).toBe(true);
  });

  it('draws the badge when the file is missing, and asks again only after a while', async () => {
    vi.useFakeTimers();
    const { SH, asked, on, settle } = page(), el = { id: 'crab', innerHTML: '' };
    on.push(el);
    SH.avatarSvg('🦀');
    asked[0].missing(); await settle();
    expect(isDrawn(el.innerHTML)).toBe(true);
    expect(isDrawn(SH.avatarSvg('🦀'))).toBe(true);
    expect(asked).toHaveLength(1);
    vi.advanceTimersByTime(31000);
    expect(isDrawn(SH.avatarSvg('🦀'))).toBe(true);
    expect(asked).toHaveLength(2);
    asked[1].ok(); await settle();
    expect(hasPortrait(el.innerHTML)).toBe(true);
  });

  it('does not wait long for a slow network', async () => {
    vi.useFakeTimers();
    const { SH, asked, settle } = page();
    SH.avatarSvg('🐼');
    vi.advanceTimersByTime(800);
    expect(isDrawn(SH.avatarSvg('🐼'))).toBe(true);
    asked[0].ok(); await settle();
    expect(hasPortrait(SH.avatarSvg('🐼'))).toBe(true);
  });

  it('gives an unknown avatar the plain badge without asking', () => {
    const { SH, asked } = page();
    expect(isDrawn(SH.avatarSvg('⚡'))).toBe(true);
    expect(asked).toHaveLength(0);
  });

  it('keeps the data URL drawn', () => {
    const { SH, asked } = page();
    expect(decodeURIComponent(SH.avatarDataUrl('🦊'))).toContain('radialGradient');
    expect(asked).toHaveLength(0);
  });
});
