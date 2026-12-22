// The phone-to-TV input line (public/js/input-link.js): nothing lost, nothing played twice,
// and a new line after either side reloads.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const src = readFileSync(new URL('../../public/js/input-link.js', import.meta.url), 'utf8');
const playerHtml = readFileSync(new URL('../../public/player.html', import.meta.url), 'utf8');
const hostHtml = readFileSync(new URL('../../public/host.html', import.meta.url), 'utf8');

function load() {
  const sent = [];
  const pcs = [];
  class FakePc {
    constructor() { this.connectionState = 'new'; this.close = vi.fn(); this.candidates = []; pcs.push(this); }
    createDataChannel(label, options) {
      this.channel = { label, options, readyState: 'connecting', sent: [], close: vi.fn(), send(raw) { this.sent.push(JSON.parse(raw)); } };
      return this.channel;
    }
    async createOffer() { return { type: 'offer' }; }
    async createAnswer() { return { type: 'answer' }; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription(d) { this.remote = d; }
    async addIceCandidate(c) { this.candidates.push(c); }
  }
  const SH = {};
  runInNewContext(src, {
    SH, send: m => sent.push(m), RTCPeerConnection: FakePc, JSON, Math, Object, Array, Map, String, Promise,
    RTCSessionDescription: function (x) { return x; }, RTCIceCandidate: function (x) { return { ...x }; }, setTimeout, clearTimeout,
  });
  return { SH, sent, pcs };
}

function openPhone(h, link) {
  const dc = { readyState: 'open', sent: [], close: vi.fn(), send(raw) { this.sent.push(JSON.parse(raw)); } };
  h.pcs.at(-1).ondatachannel({ channel: dc });
  h.pcs.at(-1).connectionState = 'connected';
  expect(link.isOpen()).toBe(true);
  return dc;
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('input link', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('sends a one-off input on both lines with one id, and the TV plays it once', () => {
    const h = load();
    const phone = h.SH.phoneLink({ onState: vi.fn(), onMessage: vi.fn() });
    phone.start();
    const dc = openPhone(h, phone);
    phone.input({ cmd: 'left' }, { rnCmd: 'left' });
    phone.input({ cmd: 'left' }, { rnCmd: 'left' });
    const signals = h.sent.map(m => m.signal);
    expect(dc.sent.map(m => m.iid)).toEqual(signals.map(s => s.iid));
    expect(dc.sent[0].iid).not.toBe(dc.sent[1].iid);

    const tv = h.SH.tvLink({ label: 'x', onMessage: vi.fn() });
    const played = [...dc.sent, ...signals].filter(m => tv.accept('p1', m.iid));
    expect(played).toHaveLength(2);
    expect(tv.accept('p2', dc.sent[0].iid)).toBe(true); // ids are per player
    expect(tv.accept('p1', undefined)).toBe(true);      // an older phone page sends none
  });

  it('keeps inputs on WebSocket and stops the stream when the channel is dead but still reads open', () => {
    const h = load();
    const phone = h.SH.phoneLink({ onState: vi.fn(), onMessage: vi.fn() });
    phone.start();
    const dc = openPhone(h, phone);
    h.pcs[0].connectionState = 'disconnected';
    expect(phone.stream({ yaw: 1 })).toBe(false);
    phone.input({ type: 'toss' }, { tnToss: true });
    expect(dc.sent).toHaveLength(0);
    expect(h.sent.at(-1).signal.tnToss).toBe(true);
  });

  it('asks for a new offer when none came, backs off, and stops once the channel opens', async () => {
    const h = load();
    const phone = h.SH.phoneLink({ onState: vi.fn(), onMessage: vi.fn() });
    const hellos = () => h.sent.filter(m => m.signal.rtcHello).length;
    phone.start();
    await vi.advanceTimersByTimeAsync(2500);
    expect(hellos()).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(hellos()).toBe(2);
    openPhone(h, phone);
    await vi.advanceTimersByTimeAsync(120000);
    expect(hellos()).toBe(2);
    phone.close();
    await vi.advanceTimersByTimeAsync(120000);
    expect(hellos()).toBe(2);
  });

  it('answers a second offer with a fresh peer and ignores candidates of the old one', async () => {
    const h = load();
    const phone = h.SH.phoneLink({ onState: vi.fn(), onMessage: vi.fn() });
    phone.start();
    phone.signal({ sdp: { type: 'offer' }, pid: 'a-1' });
    await flush();
    phone.signal({ sdp: { type: 'offer' }, pid: 'b-1' });
    await flush();
    expect(h.pcs).toHaveLength(2);
    expect(h.pcs[0].close).toHaveBeenCalled();
    expect(h.sent.filter(m => m.signal.sdp).map(m => m.signal.pid)).toEqual(['a-1', 'b-1']);
    phone.signal({ candidate: { c: 'old' }, pid: 'a-1' });
    phone.signal({ candidate: { c: 'new' }, pid: 'b-1' });
    expect(h.pcs[1].candidates.map(c => c.c)).toEqual(['new']);
  });

  it('the TV replaces a player\'s line when the phone says hello', async () => {
    const h = load();
    const tv = h.SH.tvLink({ label: 'x', onMessage: vi.fn() });
    tv.connect('p1');
    tv.connect('p1');
    tv.connect('bot_1');
    await flush();
    expect(h.pcs).toHaveLength(1);
    tv.signal('p1', { rtcHello: true });
    await flush();
    expect(h.pcs).toHaveLength(2);
    expect(h.pcs[0].close).toHaveBeenCalled();
    const [first, second] = h.sent.filter(m => m.signal.sdp).map(m => m.signal.pid);
    expect(second).not.toBe(first);
    tv.signal('p1', { sdp: { type: 'answer' }, pid: first });
    await flush();
    expect(h.pcs[1].remote).toBeUndefined(); // an answer meant for the old line
  });

  it('both pages load it before the games, and join only after the game scripts have run', () => {
    for (const html of [playerHtml, hostHtml]) {
      expect(html.indexOf('/js/input-link.js')).toBeGreaterThan(html.indexOf('/js/game-api.js'));
      expect(html).toMatch(/readyState === 'loading'\) document\.addEventListener\('DOMContentLoaded'/);
    }
  });
});
