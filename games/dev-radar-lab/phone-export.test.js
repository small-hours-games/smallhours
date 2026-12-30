import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./client/phone.js', import.meta.url), 'utf8');
const HEADER = 't_ms,kind,source,v1,v2,v3\n';
const END = '\u0004';

// Runs phone.js with a fake page and a fake, already open link to the TV
function load() {
  const button = { textContent: 'Download CSV' };
  const saved = [];
  const pcs = [];
  let game = null;

  class FakePeerConnection {
    constructor() { this.channels = {}; pcs.push(this); }
    createDataChannel(label) {
      const ch = { readyState: 'open', sent: [], send(data) { this.sent.push(data); }, close() { this.readyState = 'closed'; } };
      this.channels[label] = ch;
      return ch;
    }
    async createOffer() { return {}; }
    async setLocalDescription() {}
    close() {}
  }

  const window = { addEventListener() {}, removeEventListener() {} };
  runInNewContext(source, {
    window,
    document: {
      visibilityState: 'visible',
      body: { appendChild() {} },
      getElementById: id => (id === 'rlExportBtn' ? button : null),
      querySelectorAll: () => [],
      createElement: () => ({ click() {}, remove() {} }),
      addEventListener() {},
      removeEventListener() {},
    },
    navigator: {},
    SH: {
      motionAccess: () => ({ start() {}, stop() {} }),
      registerGame(id, def) { game = def; },
    },
    RTCPeerConnection: FakePeerConnection,
    Blob: class { constructor(parts) { saved.push(parts.join('')); } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    send() {},
    showToast() {},
    setTimeout: fn => { fn(); },
    setInterval: () => 1,
    clearInterval() {},
  });
  game.render({ phase: 'live', segments: [] });

  return {
    button,
    saved,
    pcs,
    tap: () => window.rlExport(),
    channel: () => pcs[pcs.length - 1].channels.export,
  };
}

describe('radar lab CSV export on the phone', () => {
  it('ignores a second tap while an export is arriving', () => {
    const p = load();
    const ch = p.channel();
    p.tap();
    ch.onmessage({ data: HEADER });
    p.tap();
    ch.onmessage({ data: '1.0,rtt,a,5.00,,\n' });
    ch.onmessage({ data: END });
    expect(ch.sent).toEqual(['export']);
    expect(p.saved).toEqual([HEADER + '1.0,rtt,a,5.00,,\n']);
  });

  it('starts a new export after the first one finishes', () => {
    const p = load();
    const ch = p.channel();
    p.tap();
    ch.onmessage({ data: HEADER });
    ch.onmessage({ data: END });
    expect(p.button.textContent).toBe('Download CSV');
    p.tap();
    ch.onmessage({ data: HEADER });
    ch.onmessage({ data: END });
    expect(ch.sent).toEqual(['export', 'export']);
    expect(p.saved).toEqual([HEADER, HEADER]);
  });

  it('starts a new export after the link drops halfway', () => {
    const p = load();
    p.tap();
    p.channel().onmessage({ data: HEADER });
    p.pcs[0].connectionState = 'failed';
    p.pcs[0].onconnectionstatechange();
    expect(p.pcs).toHaveLength(2);
    expect(p.button.textContent).toBe('Download CSV');

    const ch = p.channel();
    p.tap();
    ch.onmessage({ data: HEADER });
    ch.onmessage({ data: END });
    expect(ch.sent).toEqual(['export']);
    expect(p.saved).toEqual([HEADER]);
  });
});
