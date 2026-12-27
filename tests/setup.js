// Page and game scripts are tested without the page around them. Their texts go through the global
// tr() of public/js/i18n.js; here it answers in English.
globalThis.tr = (text, values = {}) => String(text ?? '').replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
