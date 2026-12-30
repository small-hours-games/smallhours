// Stroke Lab on the TV: says in big letters which stroke comes now. The tones are on the phone.
(function () {
  'use strict';
  const SETS = window.SH_STROKE_SETS;

  function person(id, me, names, code) {
    const who = `<div class="st-tv-who">${escapeHtml(names[id] || 'Player')}</div>`;
    if (me.done) return `<div>${who}<div class="st-tv-title">Thank you!</div><div class="st-tv-how">Keep this screen open until the recording has been fetched. Room ${escapeHtml(code)}</div></div>`;
    const set = SETS.find(s => s.id === me.now?.set);
    if (!set) return `<div>${who}<div class="st-tv-title">Get ready</div><div class="st-tv-how">Hold your phone as if you\u2019re reading it</div></div>`;
    const have = me.now.running ? me.sets[set.id] || 0 : 0;
    const dots = set.strokes.map((_, i) => `<i class="${i < have ? 'is-on' : ''}"></i>`).join('');
    return `<div>${who}<div class="st-tv-title">${me.now.running && set.cues ? set.cues[have % set.cues.length] : set.title}</div><div class="st-tv-how">${me.now.running ? set.how : 'Press Start on the phone'}</div><div class="st-tv-dots">${dots}</div></div>`;
  }

  SH.registerGame('stroke-lab', {
    render(msg) {
      const names = msg.playerNames || {}, code = location.pathname.split('/').pop();
      document.getElementById('gameContent').innerHTML = `<div class="st-tv">${msg.players.map(id => person(id, msg.counts[id], names, code)).join('')}</div>`;
    },
  });
})();
