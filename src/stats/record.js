// Small Hours - One played game, as the statistics keep it. See docs/statistics.md.
//
// The game server makes a record when a game ends and the stats service (stats/) stores it; both check it with
// checkRecord, so this file has no imports. The check is also the promise in the privacy policy: only the
// fields below get through, and none of them can hold a name, a chat line, an address or an amount of money.

export const RECORD_VERSION = 1;
/** finished: played to the end. gave-up: a surrender ended it. stopped: ended with the TV's remote.
 *  left: the room closed. error: the game broke. restart: the server stopped. */
export const ENDINGS = ['finished', 'gave-up', 'stopped', 'left', 'error', 'restart'];
export const LEVELS = ['easy', 'normal', 'hard'];
export const FACT_KINDS = ['number', 'choice', 'yesno'];
export const UNITS = ['', 'ms', '%', 'points'];
export const LIMITS = { seats: 24, facts: 30, options: 20, questions: 60, answers: 24, text: 400, value: 40, ms: 24 * 3600 * 1000 };

const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;
const VERSION = /^[0-9A-Za-z.+-]{1,40}$/;
const LANGUAGE = /^[a-z]{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isPlain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const isText = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
const isCount = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const isValue = v => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || isText(v, LIMITS.value);

function onlyKeys(o, allowed, where) {
  const extra = Object.keys(o).find(k => !allowed.includes(k));
  return extra === undefined ? null : `${where} has an unknown field: ${extra}`;
}

function valuesProblem(o, max, where) {
  if (!isPlain(o)) return `${where} is not an object`;
  const list = Object.entries(o);
  if (list.length > max) return `${where} has more than ${max} values`;
  const bad = list.find(([k, v]) => !KEY.test(k) || !isValue(v));
  return bad ? `${where}.${bad[0]} cannot be kept` : null;
}

function seatProblem(s, i) {
  const at = `seats[${i}]`;
  if (!isPlain(s)) return `${at} is not an object`;
  if (s.robot !== null && !isText(s.robot, 40)) return `${at}.robot is wrong`;
  if (s.score !== null && !Number.isFinite(s.score)) return `${at}.score is wrong`;
  if (s.place !== null && !(isCount(s.place, LIMITS.seats) && s.place > 0)) return `${at}.place is wrong`;
  if (![true, false, null].includes(s.won)) return `${at}.won is wrong`;
  if (typeof s.left !== 'boolean') return `${at}.left is wrong`;
  return onlyKeys(s, ['robot', 'score', 'place', 'won', 'left', 'facts'], at) || valuesProblem(s.facts, LIMITS.facts, `${at}.facts`);
}

function questionProblem(q, i) {
  const at = `questions[${i}]`;
  if (!isPlain(q)) return `${at} is not an object`;
  if (!isText(q.key, 80)) return `${at}.key is wrong`;
  for (const f of ['text', 'right']) if (q[f] !== null && !isText(q[f], LIMITS.text)) return `${at}.${f} is wrong`;
  for (const f of ['topic', 'difficulty']) if (q[f] !== null && !isText(q[f], 80)) return `${at}.${f} is wrong`;
  if (!isCount(q.missed, LIMITS.seats)) return `${at}.missed is wrong`;
  if (!Array.isArray(q.answers) || q.answers.length > LIMITS.answers) return `${at}.answers is wrong`;
  for (const a of q.answers) {
    if (!isPlain(a) || typeof a.right !== 'boolean' || !isCount(a.ms, LIMITS.ms) || (a.choice !== null && !isText(a.choice, LIMITS.text))) return `${at} has a wrong answer entry`;
    const extra = onlyKeys(a, ['choice', 'right', 'ms'], `${at}.answers`);
    if (extra) return extra;
  }
  return onlyKeys(q, ['key', 'text', 'topic', 'difficulty', 'right', 'answers', 'missed'], at);
}

const FIELDS = ['v', 'id', 'game', 'gameVersion', 'serverVersion', 'startedAt', 'ms', 'end', 'language', 'pot', 'level', 'options', 'facts', 'seats', 'questions'];

/** Why a record cannot be kept, or null when it is fine. */
export function checkRecord(r) {
  if (!isPlain(r)) return 'not an object';
  if (r.v !== RECORD_VERSION) return `record version ${r.v} is not known`;
  if (!UUID.test(r.id)) return 'id is not a UUID';
  if (typeof r.game !== 'string' || !ID.test(r.game)) return 'game is wrong';
  for (const f of ['gameVersion', 'serverVersion']) if (typeof r[f] !== 'string' || !VERSION.test(r[f])) return `${f} is wrong`;
  if (typeof r.startedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(r.startedAt) || Number.isNaN(Date.parse(r.startedAt))) return 'startedAt is wrong';
  if (!isCount(r.ms, LIMITS.ms)) return 'ms is wrong';
  if (!ENDINGS.includes(r.end)) return 'end is wrong';
  if (typeof r.language !== 'string' || !LANGUAGE.test(r.language)) return 'language is wrong';
  if (typeof r.pot !== 'boolean') return 'pot is wrong';
  if (r.level !== null && !LEVELS.includes(r.level)) return 'level is wrong';
  if (!Array.isArray(r.seats) || !r.seats.length || r.seats.length > LIMITS.seats) return 'seats is wrong';
  if (!Array.isArray(r.questions) || r.questions.length > LIMITS.questions) return 'questions is wrong';
  let problem = onlyKeys(r, FIELDS, 'the record') || valuesProblem(r.options, LIMITS.options, 'options') || valuesProblem(r.facts, LIMITS.facts, 'facts');
  r.seats.forEach((s, i) => { problem ||= seatProblem(s, i); });
  r.questions.forEach((q, i) => { problem ||= questionProblem(q, i); });
  return problem;
}

/** Why a game's list of own numbers (stats.facts) is wrong, or null. { key: { label, kind, unit?, of?, help? } } */
export function checkFacts(facts) {
  if (!isPlain(facts)) return 'stats.facts is not an object';
  if (Object.keys(facts).length > LIMITS.facts) return `stats.facts has more than ${LIMITS.facts} entries`;
  for (const [key, f] of Object.entries(facts)) {
    if (!KEY.test(key)) return `stats.facts.${key}: the name must be letters and digits`;
    if (!isPlain(f) || !isText(f.label, 60)) return `stats.facts.${key}: label is missing`;
    if (!FACT_KINDS.includes(f.kind)) return `stats.facts.${key}: kind must be ${FACT_KINDS.join(', ')}`;
    if (f.unit !== undefined && !UNITS.includes(f.unit)) return `stats.facts.${key}: unknown unit`;
    if (f.of !== undefined && f.of !== 'game' && f.of !== 'seat') return `stats.facts.${key}: of must be game or seat`;
    if (f.help !== undefined && !isText(f.help, 200)) return `stats.facts.${key}: help is too long`;
  }
  return null;
}
