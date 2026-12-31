import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { runInNewContext } from './page-context.js';

// The real escapeHtml from host.html
const hostHtml = readFileSync(new URL('../../public/host.html', import.meta.url), 'utf8');
const escapeHtml = new Function(`return ${hostHtml.match(/function escapeHtml\(text\) \{[\s\S]*?\n    \}/)[0]}`)();

// Runs the real renderScoreboard from host.html and returns what it puts in #scoreList
function renderScores(scores, playerNames) {
  const list = {};
  const context = {
    state: { playerAvatars: { alice: '🐸', bob: '🦊', charlie: '🐼', dave: '🐯' } },
    document: { getElementById: () => list },
    escapeHtml,
    SH: { game: () => null },
  };
  runInNewContext(hostHtml.slice(hostHtml.indexOf('    function playerAvatarHtml('), hostHtml.indexOf('    function returnToLobby(')), context);
  context.renderScoreboard({ scores, playerNames }, 'quiz');
  return list.innerHTML;
}

describe('Host Scoreboard Panel - Visual & Accessibility Contract', () => {
  it('score entry has glass card styling class', () => {
    const html = renderScores({ alice: 100, bob: 50 }, { alice: 'Alice', bob: 'Bob' });
    
    // Should have glass/card class for neon/glass aesthetic
    expect(html).toContain('class="score-entry card"');
  });

  it('score panel container has proper ARIA', () => {
    const panelHTML = hostHtml.match(/<[^<>]*\bid="scorePanel"[^<>]*>/)[0];
    
    expect(panelHTML).toContain('role="region"');
    expect(panelHTML).toContain('aria-label="Live Scoreboard"');
  });

  it('score entries have rank styling (gold/silver/bronze)', () => {
    const html = renderScores({ 
      alice: 100, bob: 50, charlie: 25, dave: 10 
    }, { 
      alice: 'Alice', bob: 'Bob', charlie: 'Charlie', dave: 'Dave' 
    });
    
    // Check first place has gold rank
    expect(html).toContain('rank-gold');
    expect(html).toContain('rank-silver');
    expect(html).toContain('rank-bronze');
  });

  it('score value elements exist with proper values', () => {
    const html = renderScores({ alice: 100, bob: 50 }, { alice: 'Alice', bob: 'Bob' });
    
    expect(html).toContain('<span class="score-value">100 p</span>');
    expect(html).toContain('<span class="score-value">50 p</span>');
  });

  it('player names are escaped and displayed correctly', () => {
    const html = renderScores({ alice: 100 }, { alice: 'Alice <script>' });
    
    // Name should be HTML-escaped (escapeHtml writes numeric entities)
    expect(html).toContain('Alice &#60;script&#62;');
    expect(html).not.toContain('<script>');
  });

  it('data-player-id attribute is present for potential animations', () => {
    const html = renderScores({ alice: 100, bob: 50 }, { alice: 'Alice', bob: 'Bob' });
    
    expect(html).toContain('data-player-id="alice"');
    expect(html).toContain('data-player-id="bob"');
  });
});

// CSS contract tests - verify the shared stylesheet has the required classes
describe('Host Scoreboard Panel - CSS Contract', () => {
  const fs = require('fs');
  const css = fs.readFileSync(new URL('../../public/css/smallhours.css', import.meta.url), 'utf-8');

  it('has .card class with glassmorphism (used by score entries)', () => {
    expect(css).toContain('.card');
    expect(css).toContain('backdrop-filter');
    expect(css).toContain('var(--bg-card)');
    expect(css).toContain('var(--glass-border)');
    expect(css).toContain('border-radius: 16px');
  });

  it('has neon text shadow classes for rank styling', () => {
    expect(css).toContain('.neon');
    expect(css).toContain('text-shadow');
    expect(css).toContain('var(--neon-purple)');
    expect(css).toContain('var(--neon-green)');
  });

  it('has animation keyframes for visual feedback', () => {
    expect(css).toContain('@keyframes');
    // Check for at least one animation keyframe
    expect(css).toContain('animation:');
  });

  it('has score panel title styling (in HTML uses .score-panel-title.neon)', () => {
    // The HTML uses class="score-panel-title neon" so the .neon class provides the styling
    expect(css).toContain('.neon');
  });
});