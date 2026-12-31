// Words and numbers for the Statistics pages. No page is needed here, so the tests run it in Node.

export const FEW = 10; // a share with fewer than this behind it is marked and pale

const LETTERS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = text => String(text ?? '').replace(/[&<>"']/g, c => LETTERS[c]);

export const num = (n, digits = 0) => Number(n || 0).toLocaleString('en-GB', { maximumFractionDigits: digits });
export const plural = (n, one, many = one + 's') => num(n) + ' ' + (n === 1 ? one : many);
export const percent = (part, whole) => whole ? Math.round(part / whole * 100) : 0;

// 'race_length' and 'gave-up' as words: a new game needs no translation table here.
export const words = key => {
  const text = String(key ?? '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[-_]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
};
export const choiceName = value => {
  if (value === true || value === 'true') return 'Yes';
  if (value === false || value === 'false') return 'No';
  return /[a-z]/i.test(String(value)) ? words(value) : String(value ?? '');
};

export const ENDS = { finished: 'Finished', 'gave-up': 'Gave up', stopped: 'Stopped with the TV remote', left: 'Everybody left', error: 'Something broke', restart: 'The server restarted' };
export const RESULTS = { won: 'Won', lost: 'Lost', 'gave-up': 'Gave up' };
export const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
export const LANGUAGES = { sv: 'Swedish', en: 'English' };
export const PEOPLE = { 1: 'Alone', 2: '2 people', '3+': '3 or more people' };
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// How long something took, in the unit a person would say.
export function duration(ms) {
  if (ms == null) return '–';
  if (ms < 59950) return num(ms / 1000, 1) + ' s';
  if (ms < 3600000) {
    let min = Math.floor(ms / 60000), sec = Math.round(ms % 60000 / 1000);
    if (sec === 60) { min++; sec = 0; }
    return min + ' min' + (min < 10 && sec ? ' ' + sec + ' s' : '');
  }
  return num(ms / 3600000, ms < 36000000 ? 1 : 0) + ' h';
}

export function factValue(value, unit) {
  if (value == null) return '–';
  if (unit === 'ms') return duration(value);
  const text = num(value, Math.abs(value) < 100 ? 1 : 0);
  return unit === '%' ? text + ' %' : unit === 'points' ? text + ' points' : text;
}

// Days are 'YYYY-MM-DD' in Swedish time, the way the service counts them.
const ZONE = 'Europe/Stockholm';
export const today = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: ZONE });
export const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const dayName = (day, year) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
export const moment = (time, now = new Date()) => {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return '–';
  const old = today(at).slice(0, 4) !== today(now).slice(0, 4);
  return at.toLocaleDateString('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short', ...(old && { year: 'numeric' }) })
    + ' ' + at.toLocaleTimeString('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
};
export const hourName = h => String(h).padStart(2, '0') + ':00';

// The change against the period before, in words: { text, up } or null when there is nothing fair to compare with.
export function change(now, before, unit = '%') {
  if (before == null || now == null) return null;
  if (unit === 'points') {
    const diff = Math.round(now - before);
    return diff ? { up: diff > 0, text: `${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'point' : 'points'} ${diff > 0 ? 'more' : 'less'}` } : { up: null, text: 'the same' };
  }
  if (!before) return null;
  const diff = Math.round((now - before) / before * 100);
  return diff ? { up: diff > 0, text: num(Math.abs(diff)) + ' %' + (diff > 0 ? ' more' : ' fewer') } : { up: null, text: 'the same' };
}

// Rows sorted by one value; rows with too little behind them always come last, so 1 of 1 never tops a list.
export function sortRows(rows, value, dir = 'desc', size = () => FEW) {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const small = (size(a) < FEW) - (size(b) < FEW);
    if (small) return small;
    const x = value(a), y = value(b);
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sign;
  });
}
