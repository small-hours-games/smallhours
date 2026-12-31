import { describe, it, expect, vi } from 'vitest';
import { element, loadAdmin } from './admin-kit.js';

/** The shell with an address bar and one page of its own. */
function open(address, { fetch = async () => ({ ok: true, status: 200, json: async () => ({ user: {} }) }) } = {}) {
  const view = element({ boxes: [], replaceChildren(box) { this.boxes.push(box); }, focus() {} });
  const ids = { view };
  const made = [];
  const heard = {};
  const location = { href: '', pathname: '', search: '' };
  const goTo = to => { const url = new URL(to, 'https://smallhours.se'); Object.assign(location, { href: url.href, pathname: url.pathname, search: url.search }); };
  goTo(address);
  const { SHAdmin } = loadAdmin([], {
    fetch, location, scrollTo() {},
    history: { pushState: vi.fn((_, __, to) => goTo(to)), replaceState: vi.fn((_, __, to) => goTo(to)) },
    addEventListener: (what, fn) => { heard[what] = fn; },
    document: { getElementById: id => ids[id] ||= element({ scrollWidth: 0, clientWidth: 0 }), createElement: tag => { const el = element({ tag, remove() {} }); made.push(el); return el; } },
  });
  const seen = [];
  const add = (id, order) => SHAdmin.page({ id, title: id, order, show: (box, params) => { seen.push({ id, box, ...params, query: String(params.query) }); }, hide: () => seen.push(`${id} hidden`) });
  add('overview', 10);
  add('games', 30);
  SHAdmin.start();
  return { SHAdmin, seen, ids, location, goTo, heard, stats: () => made.find(el => el.src?.includes('stats-ui')) };
}

describe('the admin shell', () => {
  it('opens the page in the address, with what comes after it', () => {
    const { seen } = open('/admin/games/a%2Fb/c?x=1');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: 'games', rest: 'a/b/c', parts: ['a/b', 'c'], query: 'x=1' });
  });

  it('keeps the page when only the rest changes, and hides it when another one opens', async () => {
    const { SHAdmin, seen, goTo, heard } = open('/admin/games');
    await SHAdmin.go('/admin/games/quiz');
    expect(seen.map(s => s.rest ?? s)).toEqual(['', 'quiz']);
    expect(seen[1].box).toBe(seen[0].box);
    await SHAdmin.go('/admin');
    expect(seen.slice(2).map(s => s.id ?? s)).toEqual(['games hidden', 'overview']);
    goTo('/admin/games/quiz');   // the back button
    await heard.popstate();
    expect(seen.at(-1)).toMatchObject({ id: 'games', rest: 'quiz' });
    expect(seen.at(-1).box).not.toBe(seen[0].box);
  });

  it('shows an error of a page as text, with a way to try again', async () => {
    const { SHAdmin, ids } = open('/admin');
    SHAdmin.page({ id: 'music', title: 'Music', show() { throw new Error('<img src=x>'); } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await SHAdmin.go('/admin/music');
    expect(ids.view.boxes.at(-1).innerHTML).toContain('&lt;img src=x&gt;');
    expect(ids.view.boxes.at(-1).innerHTML).toContain('Try again');
  });

  it('says so when the statistics service is away, and keeps the place in the menu when it comes', async () => {
    const { SHAdmin, ids, stats } = open('/admin/statistics');
    expect(ids.view.boxes.at(-1).innerHTML).toContain('Loading');
    await stats().onerror();
    expect(ids.view.boxes.at(-1).innerHTML).toContain('Statistics cannot be reached right now');
    const show = vi.fn();
    SHAdmin.page({ id: 'statistics', title: 'Statistics', order: 1, show });   // what stats.js does
    expect(show).toHaveBeenCalledTimes(1);
    expect([...ids.menu.innerHTML.matchAll(/data-key="(\w+)"/g)].map(m => m[1])).toEqual(['overview', 'games', 'statistics']);
  });

  it('goes to the login when the session is over, and comes back to this page', async () => {
    const { SHAdmin, location } = open('/admin/games/quiz?a=1', { fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
    await expect(SHAdmin.api('/admin/api/games')).rejects.toThrow('signed out');
    expect(location.href).toBe('/admin/login?next=%2Fadmin%2Fgames%2Fquiz%3Fa%3D1');
  });

  it('gives the text of the server for an error', async () => {
    const { SHAdmin } = open('/admin', { fetch: async () => ({ ok: false, status: 502, json: async () => ({ error: 'The statistics service does not answer' }) }) });
    await expect(SHAdmin.api('/admin/api/stats/status')).rejects.toMatchObject({ status: 502, message: 'The statistics service does not answer' });
  });
});
