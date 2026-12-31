// Small charts as HTML text. Every mark says its value in words: in `data-tip` for the eye and
// in `aria-label` for a screen reader. Marks that count games are links to those games.
import { esc, num, plural, percent, addDays, daysBetween, dayName, factValue, FEW } from './format.js';

export const few = n => n < FEW ? `<span class="st-few">only ${num(n)}</span>` : '';

// A question mark that explains a word, on hover, focus and tap.
export const why = text => `<button type="button" class="st-why" data-tip="${esc(text)}" aria-label="What is this? ${esc(text)}">?</button>`;

// A share as a bar and a number. Too little behind it: pale, and it says how little.
export function share(part, whole, { tone = 'coral', to } = {}) {
  if (!whole) return '<span class="st-few">none</span>';
  const p = percent(part, whole), text = to && part ? `<a href="${esc(to)}">${p} %</a>` : p + ' %';
  return `<span class="st-share${whole < FEW ? ' is-few' : ''}">${few(whole)}<span class="st-bar" aria-hidden="true"><i class="st-${tone}" style="width:${p}%"></i></span><span class="st-pc">${text}</span></span>`;
}

// Bars side by side. rows: [{ name, games, href, axis }]. Tab reaches the chart once; the arrow keys go through it.
export function columns(rows, { label, axis }) {
  const top = Math.max(1, ...rows.map(r => r.games));
  let first = true;
  const bars = rows.map(r => {
    const text = r.name + ': ' + plural(r.games, 'game'), height = r.games ? Math.max(1.5, r.games / top * 100) : 0;
    const inside = `<b style="height:${height.toFixed(1)}%"></b>`;
    if (!r.games || !r.href) return `<span class="st-col" data-tip="${esc(text)}" role="img" aria-label="${esc(text)}">${inside}</span>`;
    const tab = first ? 0 : -1;
    first = false;
    return `<a class="st-col" href="${esc(r.href)}" tabindex="${tab}" data-tip="${esc(text)}" aria-label="${esc(text)}">${inside}</a>`;
  }).join('');
  return `<div class="st-cols${rows.length > 45 ? ' is-tight' : ''}" role="group" data-chart aria-label="${esc(label)}">${bars}</div><div class="st-axis" aria-hidden="true">${axis.map(a => `<span>${esc(a)}</span>`).join('')}</div>`;
}

// Every day of the period, also those without a game; whole weeks (from Monday) when the days are too many to see.
export function buckets(days, from, to) {
  const found = new Map(days.map(d => [d.day, d.games]));
  const start = from || days.map(d => d.day).sort()[0] || to;
  if (daysBetween(start, to) < 92) {
    return { unit: 'day', rows: Array.from({ length: daysBetween(start, to) + 1 }, (_, i) => addDays(start, i)).map(day => ({ from: day, to: day, games: found.get(day) || 0 })) };
  }
  const monday = day => addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const rows = [];
  for (let at = monday(start); at <= to; at = addDays(at, 7)) rows.push({ from: at < start ? start : at, to: addDays(at, 6) > to ? to : addDays(at, 6), games: 0 });
  for (const [day, games] of found) {
    const row = rows[Math.floor(daysBetween(monday(start), day) / 7)];
    if (row) row.games += games;
  }
  return { unit: 'week', rows };
}

export function timeline(days, { from, to, link }) {
  const { unit, rows } = buckets(days, from, to), year = rows[0].from.slice(0, 4) !== to.slice(0, 4);
  const top = Math.max(0, ...rows.map(r => r.games));
  const name = r => unit === 'day' ? dayName(r.from, year) : `${dayName(r.from, year)} to ${dayName(r.to, year)}`;
  return { unit, html: columns(rows.map(r => ({ name: name(r), games: r.games, href: link(r) })), {
    label: `Games a ${unit}, ${dayName(rows[0].from, true)} to ${dayName(to, true)}. Most in a ${unit}: ${top}.`,
    axis: rows.length > 1 ? [dayName(rows[0].from, year), `most in a ${unit}: ${num(top)}`, dayName(to, year)] : [dayName(to, year)],
  }) };
}

// Weekday by hour: the brighter the square, the more games. week: 7 lists of 24 numbers, Monday first.
export function heat(week, names, link) {
  const top = Math.max(1, ...week.flat());
  let first = true;
  const cell = (n, d, h) => {
    const text = `${names[d]} ${String(h).padStart(2, '0')}:00: ${plural(n, 'game')}`;
    if (!n) return `<span data-tip="${esc(text)}"></span>`;
    const tab = first ? 0 : -1;
    first = false;
    return `<a href="${esc(link(d + 1, h))}" tabindex="${tab}" style="--n:${Math.round(18 + n / top * 82)}%" data-tip="${esc(text)}" aria-label="${esc(text)}"></a>`;
  };
  const rows = week.map((hours, d) => {
    const all = hours.reduce((a, b) => a + b, 0);
    return `<span class="st-day">${names[d].slice(0, 3)}</span>${hours.map((n, h) => cell(n, d, h)).join('')}<span class="st-sum">${all ? `<a href="${esc(link(d + 1))}" aria-label="${names[d]}: ${plural(all, 'game')}">${num(all)}</a>` : 0}</span>`;
  });
  const hours = Array.from({ length: 24 }, (_, h) => `<small>${h % 3 ? '' : String(h).padStart(2, '0')}</small>`).join('');
  return `<div><div class="st-heat" role="group" data-chart aria-label="Games by weekday and the hour they started, Swedish time. Most in one hour: ${num(top)}.">${rows.join('')}<small></small>${hours}<small></small></div></div><p class="st-note st-scale" aria-hidden="true">None <i style="--n:0%"></i><i style="--n:30%"></i><i style="--n:65%"></i><i style="--n:100%"></i> ${num(top)}</p>`;
}

// Names with bars after them. rows: [{ name, n, href, tone, note }], as shares of `whole`.
export function shares(rows, whole, { tone = 'sky' } = {}) {
  return `<div class="st-rows${whole < FEW ? ' is-few' : ''}">${rows.map(r => {
    const count = num(r.n);
    return `<div class="st-row"><span class="st-name">${esc(r.name)}${r.note ? ` <small>${esc(r.note)}</small>` : ''}</span><span class="st-bar" aria-hidden="true"><i class="st-${r.tone || tone}" style="width:${whole ? r.n / whole * 100 : 0}%"></i></span><span class="st-num">${r.href && r.n ? `<a href="${esc(r.href)}">${count}</a>` : count} <small>${percent(r.n, whole)} %</small></span></div>`;
  }).join('')}${whole < FEW ? `<p class="st-note">Only ${num(whole)} so far, so the shares say little.</p>` : ''}</div>`;
}

// Won, lost and given up as one bar, with the counts under it. Lost is striped, so that nobody has to tell green from red.
export function outcome({ games, won, lost, gaveUp }, name, link) {
  const even = games - won - lost - gaveUp;
  const parts = [['won', won, 'mint', 'won'], ['lost', lost, 'coral st-striped', 'lost'], ['gave-up', gaveUp, 'lilac', 'gave up']];
  return `<div class="st-out${games < FEW ? ' is-few' : ''}"><span class="st-name">${esc(name)}</span><span class="st-bar" aria-hidden="true">${parts.map(([, n, tone, text]) => n ? `<i class="st-${tone}" style="flex:${n}" data-tip="${num(n)} ${text}"></i>` : '').join('')}</span>`
    + `<span class="st-num">${percent(won, games)} % won</span><span class="st-counts">${parts.map(([key, n, , text]) => n ? `<a href="${esc(link(key))}">${num(n)} ${text}</a>` : `<span>0 ${text}</span>`).join('')}${even > 0 ? `<span>${num(even)} without a winner</span>` : ''}<span>of ${num(games)}</span>${few(games)}</span></div>`;
}

// Where most values lie: a line from the lowest to the highest tenth and a mark at the typical one.
// rows: [{ name, fact }] share one scale, so they can be compared by eye.
// Without a name there is one line alone, and the panel around it says the numbers.
export function spreads(rows, unit) {
  const seen = rows.filter(r => r.fact?.count && r.fact.median != null);
  if (!seen.length) return '<p class="st-note">Nothing to show for these games.</p>';
  const lowest = Math.min(0, ...seen.map(r => r.fact.p10 ?? r.fact.median)), highest = Math.max(...seen.map(r => r.fact.p90 ?? r.fact.median));
  const at = v => highest === lowest ? 0 : (v - lowest) / (highest - lowest) * 100;
  const show = v => factValue(v, unit), alone = !rows[0].name;
  return `<div class="st-rows${alone ? ' is-alone' : ''}">${rows.map(({ name, fact }) => {
    if (!fact?.count || fact.median == null) return `<div class="st-row"><span class="st-name">${esc(name)}</span><span class="st-few">no numbers</span><span></span></div>`;
    const lo = fact.p10 ?? fact.median, hi = fact.p90 ?? fact.median;
    return `<div class="st-row${fact.count < FEW ? ' is-few' : ''}">${alone ? '' : `<span class="st-name">${esc(name)} ${few(fact.count)}</span>`}<span class="st-spread" role="img" aria-label="Typical ${esc(show(fact.median))}, most between ${esc(show(lo))} and ${esc(show(hi))}" data-tip="Most are between ${esc(show(lo))} and ${esc(show(hi))}. Average ${esc(show(fact.average))}."><i style="left:${at(lo)}%;width:${Math.max(0, at(hi) - at(lo))}%"></i><b style="left:${at(fact.median)}%"></b></span>${alone ? '' : `<span class="st-num">${esc(show(fact.median))}</span>`}</div>`;
  }).join('')}<div class="st-axis st-inset" aria-hidden="true"><span>${esc(show(lowest))}</span><span>${esc(show(highest))}</span></div></div>`;
}
