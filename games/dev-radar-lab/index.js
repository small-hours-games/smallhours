import rules from './rules.js';

// Radar Lab: measures whether WiFi can sense movement in the room with only the TV
// and phones (issue #163, inspired by RavenScope). Dev tool, hidden by default.
export default function defineGame() {
  return {
    ...rules,
    id: 'radar-lab',
    aliases: ['dev-radar-lab'],
    category: 'dev',
    status: 'dev',
    order: 99,
    label: 'Radar Lab',
    icon: '📡',
    theme: { color: '#a78bfa' },
    hasUi: true,
    hidden: true, // Development game: toggle on/off in /admin -> Lobby Visibility
    min: 1,
    max: 8,
    blurb: 'Dev tool • Can WiFi sense the room? Phone↔TV ping jitter + TV RSSI',
    music: false,
    roundCountdown: false,
  };
}
