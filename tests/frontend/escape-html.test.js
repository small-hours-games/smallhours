import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

describe.each(['host', 'player'])('%s.html escapeHtml', page => {
  const html = readFileSync(new URL(`../../public/${page}.html`, import.meta.url), 'utf8');
  const source = html.match(/function escapeHtml\(text\) \{[\s\S]*?\n    \}/)[0];
  const escapeHtml = new Function(`return ${source}`)();

  it('escapes markup and quotes so a name cannot leave an attribute', () => {
    expect(escapeHtml(`"<a b='c'>&`)).toBe('&#34;&#60;a b=&#39;c&#39;&#62;&#38;');
  });

  it('turns a missing value into an empty string', () => {
    expect(escapeHtml(undefined)).toBe('');
  });
});
