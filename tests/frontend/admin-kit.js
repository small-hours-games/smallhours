// The scripts of /admin without a browser: the real shell and the files asked for, with just enough page around them.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL(`../../public/js/${file}`, import.meta.url), 'utf8');

export function element(extra = {}) {
  const parts = {};
  return {
    innerHTML: '', textContent: '', className: '', value: '', hidden: false, checked: false, dataset: {}, style: {},
    contains: () => false,
    append() {},
    addEventListener() {},
    querySelectorAll: () => [],
    /** Every [data-part=…] exists, and is the same one each time. */
    querySelector(what) { return parts[what] ||= element(); },
    part(name) { return this.querySelector(`[data-part=${name}]`); },
    ...extra,
  };
}

/** `ask` answers the questions instead of a dialog. @returns the window the scripts ran in; SHAdmin and SHPots are on it */
export function loadAdmin(files, { ask = async () => true, ...globals } = {}) {
  const document = {
    title: 'Smallhours admin', hidden: false, activeElement: null, body: element(), head: element(),
    getElementById: () => element(), createElement: () => element(), addEventListener() {}, removeEventListener() {},
    ...globals.document,
  };
  const window = { console, URL, URLSearchParams, ArrayBuffer, setTimeout, clearTimeout, location: { pathname: '/admin', search: '', href: 'https://smallhours.se/admin' }, history: {}, localStorage: {}, ...globals, document };
  window.window = window;
  runInNewContext(read('admin/shell.js'), window, { filename: 'admin/shell.js' });
  window.SHAdmin.ask = ask;
  for (const file of files) runInNewContext(read(file), window, { filename: file });
  return window;
}
