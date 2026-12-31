// The test TV over adb.
export const DEVICE = '10.10.0.57:5555';
export const APP = 'se.aldervall.smallhours.tv.dev';
const LAUNCHER = /launcher|tvlauncher|dreamx|backdrop|smallhours/i;

export function createTv(io, device = io.env.SMALLHOURS_TV || DEVICE) {
  const run = async (args, what) => {
    const r = await io.exec('adb', args);
    if (r.code === null) throw new Error('adb is not installed (Arch: pacman -S android-tools)');
    if (r.code !== 0) throw new Error(`${what || 'adb'}: ${(r.stderr || String(r.stdout)).trim() || `stopped with code ${r.code}`}`);
    return r.stdout;
  };
  const adb = (...args) => run(['-s', device, ...args]);
  const shell = async cmd => String(await adb('shell', cmd));

  const tv = {
    device, adb, shell,
    async connect() {
      if (device.includes(':')) await run(['connect', device]);
      const state = await io.exec('adb', ['-s', device, 'get-state']);
      if (state.code !== 0) throw new Error(`the TV ${device} does not answer. Is it on, and is this computer allowed to debug it?`);
    },
    async status() {
      const out = await shell('echo "model=$(getprop ro.product.model)"; echo "android=$(getprop ro.build.version.release)"; echo "up=$(cut -d" " -f1 /proc/uptime)"; '
        + `dumpsys power | grep -m1 mWakefulness=; dumpsys window | grep -m1 mCurrentFocus; dumpsys package ${APP} | grep -m1 versionName; `
        + 'dumpsys media_session | grep -E "^ *(package=|state=PlaybackState)"');
      return readStatus(out);
    },
    /** Why the TV must be left alone, or null. */
    inUse(s) {
      if (s.playing.length) return `${s.playing.join(', ')} is playing on the TV`;
      if (s.awake && s.front && !LAUNCHER.test(s.front)) return `${s.front} is open on the TV`;
      return null;
    },
    async openApp() {
      await shell('input keyevent KEYCODE_WAKEUP');
      await shell(`am start -n ${APP}/se.aldervall.smallhours.tv.MainActivity`);
    },
    closeApp: () => shell(`am force-stop ${APP}`),
    /** The address of the app's debugger on this computer. */
    async debuggerUrl() {
      for (let i = 0; i < 30; i++) {
        const pid = String((await io.exec('adb', ['-s', device, 'shell', 'pidof', APP])).stdout).trim().split(/\s+/)[0];
        if (pid) {
          const port = String(await adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`)).trim();
          tv.forwarded = port;
          for (let k = 0; k < 5; k++) {
            try { if ((await fetch(`http://127.0.0.1:${port}/json`)).ok) return `http://127.0.0.1:${port}`; } catch { /* not yet */ }
            await io.sleep(500);
          }
          await tv.unforward();
        }
        await io.sleep(500);
      }
      throw new Error(`the debugger of ${APP} does not answer. Is the dev app installed? (FLAVOR=dev ./build.sh in android-tv/)`);
    },
    async unforward() {
      if (tv.forwarded) await io.exec('adb', ['-s', device, 'forward', '--remove', `tcp:${tv.forwarded}`]);
      tv.forwarded = null;
    },
    /** MB used by the app, graphics included. */
    async memory() {
      const m = /TOTAL(?: PSS:)?\s+(\d+)/.exec(await shell(`dumpsys meminfo ${APP}`));
      return m ? Math.round(m[1] / 1024) : null;
    },
    shot: () => adb('exec-out', 'screencap', '-p'),
    reboot: () => adb('reboot'),
  };
  return tv;
}

export function readStatus(out) {
  const get = re => re.exec(out)?.[1]?.trim() || null;
  const playing = [];
  let app = null;
  for (const line of out.split('\n')) {
    const p = /^\s*package=(\S+)/.exec(line);
    if (p) app = p[1];
    if (app && /state=PlaybackState \{state=(?:PLAYING|3\b)/.test(line)) playing.push(app);
  }
  return {
    model: get(/^model=(.*)$/m), android: get(/^android=(.*)$/m), hours: Number(get(/^up=(.*)$/m)) / 3600 || 0,
    awake: /mWakefulness=Awake/.test(out), front: get(/mCurrentFocus=Window\{\S+ \S+ ([^/}\s]+)/),
    app: get(/versionName=(\S+)/), playing,
  };
}
