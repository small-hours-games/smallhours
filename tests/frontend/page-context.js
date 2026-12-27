// runInNewContext for pieces of the pages: with the text helpers every page script can count on
// (public/js/i18n.js), in English and with the picture tiles unless the test says otherwise.
import { runInNewContext as run } from 'node:vm';

export function runInNewContext(code, context = {}) {
  context.tr ||= globalThis.tr;
  context.trKey ||= globalThis.trKey;
  context.SH ||= {};
  context.SH.settings ||= () => ({ language: 'en', simpleTiles: false });
  return run(code, context);
}
