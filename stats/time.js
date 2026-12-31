// Small Hours - Days and hours as people in Sweden see them.

const swedish = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
const DAY_MS = 24 * 3600 * 1000;

/** The Swedish day ('2026-12-31'), hour (0-23) and weekday (1 is Monday) of a moment in ms. */
export function localTime(ms) {
  const part = Object.fromEntries(swedish.formatToParts(ms).map(p => [p.type, p.value]));
  const day = `${part.year}-${part.month}-${part.day}`;
  return { day, hour: Number(part.hour), weekday: weekdayOf(day) };
}

/** 1 (Monday) to 7 (Sunday). */
export const weekdayOf = day => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Calendar days have no summer time, so they are counted in UTC. */
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export function isDay(text) {
  if (!/^\d{4}-\d\d-\d\d$/.test(text)) return false;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(text);   // refuses 2026-02-30
}
