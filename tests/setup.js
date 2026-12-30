// Page and game scripts are tested without the page around them. Their texts go through the global
// tr() of public/js/i18n.js; here it answers in English.
globalThis.tr = (text, values = {}) => String(text ?? '').replace(/##.*$/, '').replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
globalThis.trKey = text => text;
// Tests use the games in the repo, whatever is installed on this machine.
process.env.GAMES_DATA_DIR ??= new URL('../tmp/no-installed-games', import.meta.url).pathname;
