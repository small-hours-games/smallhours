// What everyone in a room shares and anyone in it may change: the language, and how the board
// of games looks. No player is special, so there is no "host only" setting here.

export const LANGUAGES = ['en', 'sv'];

export const DEFAULT_SETTINGS = Object.freeze({ language: 'en', simpleTiles: false });

/** The valid parts of what a screen sent, or null when there are none. */
export function readSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  if (LANGUAGES.includes(input.language)) out.language = input.language;
  if (typeof input.simpleTiles === 'boolean') out.simpleTiles = input.simpleTiles;
  return Object.keys(out).length ? out : null;
}
