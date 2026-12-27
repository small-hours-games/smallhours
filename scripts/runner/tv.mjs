// Runs a Midnight Runner race on a real TV and tells how many frames came late. The TV app must be the dev build (it lets a
// debugger in), and open. The app refuses addresses that are not secure, so it opens the dev site's address and the debugger
// answers every request with this computer's files: nothing on the dev site is changed or used.
// Restart a TV that has been on for days first: then every 3D game is slow.
//   node scripts/runner/look.mjs /tmp --serve 3977 &        in the checkout that is to be measured
//   node scripts/runner/tv.mjs 10.10.0.57:5555 "length=1500&pixels=2080000" [shot.png] ["code to run in the page before the race"]
import { execFileSync } from 'node:child_process';
const [device, query = '', shot, code] = process.argv.slice(2), PORT = 3977, CDP = 9377, PKG = 'se.aldervall.smallhours.tv.dev';
const adb = (...a) => execFileSync('adb', ['-s', device, ...a], { maxBuffer: 3e7 });
const pid = adb('shell', 'pidof', PKG).toString().trim();
adb('forward', `tcp:${CDP}`, `localabstract:webview_devtools_remote_${pid}`);
const [tab] = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).filter(t => t.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0; const waiting = new Map();
const SITE = 'https://dev.smallhours.se';
/** A request from the page: answered with the file from this computer. */
async function answer({ requestId, request }) {
  const r = await fetch(request.url.replace(SITE, `http://127.0.0.1:${PORT}`)), body = Buffer.from(await r.arrayBuffer()).toString('base64');
  call('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: [{ name: 'content-type', value: r.headers.get('content-type') || 'application/octet-stream' }], body });
}
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Fetch.requestPaused') answer(m.params); if (m.method === 'Runtime.exceptionThrown') console.log('PAGE', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); waiting.get(m.id)?.(m.result); waiting.delete(m.id); };
const call = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
const wait = ms => new Promise(ok => setTimeout(ok, ms));
await call('Runtime.enable');
await call('Fetch.enable', { patterns: [{ urlPattern: `${SITE}/*` }] });
const went = await call('Page.navigate', { url: `${SITE}/?tv=1&${query}` });
if (went.errorText) { console.log(went.errorText); process.exit(1); }
const t0 = Date.now();
let ran = false, took = !shot;
while (Date.now() - t0 < 170000) {
  await wait(1000);
  const at = await run('window.__runner && __runner.sim ? JSON.stringify([__runner.sim.race.phase, __runner.sim.race.distance / __runner.sim.race.length, __runner.sim.podium]) : ""');
  if (!at) { if (Date.now() - t0 > 25000) { console.log('no race on the page', await run('location.href + " " + document.body.innerText.slice(0, 300)')); process.exit(1); } continue; }
  const [phase, share, podium] = JSON.parse(at);
  if (code && !ran) { ran = true; await run(code); }
  if (!took && phase === 'run' && share > 0.35) { took = true; (await import('node:fs')).writeFileSync(shot, adb('exec-out', 'screencap', '-p')); }
  if (podium) { await wait(4000); break; }
  if (query.includes("start") && phase === "run") break;                  // "&start": only the loading
}
console.log(JSON.stringify(await run('report()'), null, 1));
ws.close();
