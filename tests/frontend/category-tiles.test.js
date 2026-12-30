import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
const escapeHtml = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const page = (simpleTiles = false) => {
  const context = { escapeHtml, SH_GAMES: [], SH: { settings: () => ({ language: 'en', simpleTiles }) } };
  runInNewContext(read('js/games.js'), context);
  return context;
};
const QUIZ = ['General Knowledge', 'Geography', 'History', 'Science & Nature', 'Sports', 'Film'];
const MUSIC = ['80s Hits', '90s Hits', '00s Hits', 'Today\'s Top Hits', 'Swedish Hits', 'Eurovision Winners', 'Rock Essentials', 'Disco Super Hits', 'Mix'];
const topicsOf = names => names.map((name, i) => ({ id: i + 1, name }));
const tilesOf = html => html.split(/(?=<(?:div|button) class="lobby-game-option)/).filter(Boolean);
const lit = html => tilesOf(html).map((t, i) => (/^<\w+ class="[^"]*is-selected/.test(t) ? i + 1 : 0)).filter(Boolean);

describe('The category tiles', () => {
  it('have a picture and a colour that white text can be read on, for every topic and genre', () => {
    const { SH_TOPICS } = page();
    expect(Object.keys(SH_TOPICS)).toEqual([...QUIZ, ...MUSIC]);
    for (const [name, { slug, color }] of Object.entries(SH_TOPICS)) {
      const file = new URL(`../../public/images/categories/${slug}.svg`, import.meta.url);
      expect(existsSync(file), name).toBe(true);
      expect(readFileSync(file, 'utf8'), name).not.toMatch(/<text|<script|href="(?!data:|#)/);
      const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), name).toBeGreaterThan(4.5);
    }
  });

  it('light every category in the game on the TV, with its number of questions', () => {
    const { html, className } = page().shTopics({ topics: topicsOf(QUIZ), tallies: { 2: 3, 4: 1 }, shares: { 2: 9, 4: 1 } });
    const tiles = tilesOf(html);
    expect(className).toBe('is-topics');
    expect(lit(html)).toEqual([2, 4]);
    expect(tiles[1]).toContain('/images/categories/geography.svg');
    expect(tiles[1]).toContain('9 questions');
    expect(tiles[1]).toContain('3 votes');
    expect(tiles[3]).toContain('>1 question<');
    expect(tiles[3]).toContain('>1 vote<');
    expect(tiles[0]).not.toMatch(/question|vote<|✓/);
    expect(html).not.toContain('Most picked');
  });

  it('light what has votes until the questions are dealt, and leave out what got none', () => {
    const { shTopics } = page();
    expect(lit(shTopics({ topics: topicsOf(QUIZ), tallies: { 3: 1 } }).html)).toEqual([3]);
    expect(lit(shTopics({ topics: topicsOf(QUIZ), tallies: { 3: 1, 5: 1 }, shares: { 3: 10 } }).html)).toEqual([3]);
    expect(lit(shTopics({ topics: topicsOf(QUIZ) }).html)).toEqual([]);
  });

  it('are buttons on a phone, where only your own is chosen and the others in the game are marked', () => {
    const { html, className } = page().shTopics({
      topics: topicsOf(MUSIC), tallies: { 1: 1, 9: 1 }, shares: { 1: 5, 9: 5 },
      vote: c => ({ mine: c.id === 9, attrs: `onclick="voteCategory(${c.id})"` }),
    });
    const tiles = tilesOf(html);
    expect(className).toBe('is-topics is-nine');
    expect(lit(html)).toEqual([9]);
    expect(tiles[8]).toMatch(/^<button [^>]*aria-pressed="true" onclick="voteCategory\(9\)"/);
    expect(tiles[8]).toContain('✓ Your vote');
    expect(tiles[0]).toContain('is-playing');
    expect(tiles[0]).toContain('aria-pressed="false"');
    expect(tiles[0]).toContain('5 questions');
    expect(tiles[0]).not.toContain('Your vote');
  });

  it('fall back to an emoji for an unknown category, and never let a name become HTML', () => {
    const { html } = page().shTopics({ topics: topicsOf(['Entertainment: Video Games', 'constructor', '<img src=x>', 'Entertainment: Film']) });
    const tiles = tilesOf(html);
    expect(tiles[0]).toContain('🕹️');
    expect(tiles[0]).toContain('>Video Games<');
    expect(tiles[0]).not.toContain('<img');
    expect(tiles[1]).not.toContain('<img');
    expect(tiles[2]).toContain('&lt;img src=x&gt;');
    expect(tiles[3]).toContain('/images/categories/film.svg');
  });

  it('keep the badge on the simple board, without picture or icon', () => {
    const { html } = page(true).shTopics({ topics: topicsOf(QUIZ), tallies: { 1: 1 }, shares: { 1: 10 } });
    expect(html).not.toMatch(/tile-art|<img/);
    expect(tilesOf(html)[0]).toContain('is-plain');
    expect(tilesOf(html)[0]).toContain('10 questions');
  });

  it('stand still when only votes change, so nothing plays again and a thumb keeps its button', () => {
    // Just enough of a page: each tile is an element with attributes and four parts.
    const parse = html => tilesOf(html).map(text => {
      const [, tag, attributes, inside] = /^<(\w+)([^>]*)>([\s\S]*)<\/\w+>$/.exec(text);
      const all = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
      const parts = inside.split(/(?=<span class="(?:tile-art|tile-text|topic-share|topic-mark)")/);
      return {
        tagName: tag, dataset: { topic: all['data-topic'] }, all,
        get attributes() { return Object.entries(all).map(([name, value]) => ({ name, value })); },
        getAttribute: name => all[name], setAttribute(name, value) { all[name] = value; },
        children: parts.map(innerHTML => ({ innerHTML, classList: { contains: c => innerHTML.startsWith(`<span class="${c}"`) } })),
      };
    });
    const element = () => ({ children: [], drawn: 0, className: '', set innerHTML(html) { this.drawn++; this.children = parse(html); } });
    const context = page();
    context.document = { createElement: () => ({ content: {}, set innerHTML(html) { this.content.children = parse(html); } }) };
    const el = element();
    const draw = (names, tallies, shares) => context.shDrawTopics(el, context.shTopics({ topics: topicsOf(names), tallies, shares }), 'phone-lobby');

    draw(QUIZ, {}, {});
    const [first] = el.children;
    draw(QUIZ, { 1: 2 }, { 1: 10 });
    expect(el.drawn).toBe(1);
    expect(el.children[0]).toBe(first);
    expect(first.all.class).toContain('is-selected');
    expect(first.children[2].innerHTML).toContain('10 questions');
    expect(el.className).toBe('phone-lobby is-topics');
    draw(MUSIC, {}, {});
    expect(el.drawn).toBe(2);
    expect(el.children).toHaveLength(9);
  });
});
