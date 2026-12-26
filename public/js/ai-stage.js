// Shared TV stage helpers for the AI cast (Nova-7, Glitch, Prof. Byte, Turbo, Echo).
// Gives every card game consistent robot seat rigs, entrance animations, and quip bubbles.
(function (root) {
  'use strict';

  var bubbles = {};
  var introDone = false;

  function findSeat(id) {
    var content = document.getElementById('gameContent');
    if (!content || !id) return null;
    var esc = root.CSS && CSS.escape ? CSS.escape(id) : String(id);
    return content.querySelector('[data-player-id="' + esc + '"]');
  }

  function say(id, text, ms) {
    var seat = findSeat(id);
    if (!seat || !text) return;
    var r = seat.getBoundingClientRect();
    if (!r.width && !r.height) return;
    if (bubbles[id]) bubbles[id].remove();
    var b = document.createElement('div');
    b.className = 'ai-bubble';
    b.textContent = text;
    b.style.left = (r.left + r.width / 2).toFixed(0) + 'px';
    b.style.top = (r.top + 6).toFixed(0) + 'px';
    document.body.appendChild(b);
    bubbles[id] = b;
    setTimeout(function () {
      b.classList.add('ai-bubble-out');
      setTimeout(function () { b.remove(); }, 400);
      if (bubbles[id] === b) delete bubbles[id];
    }, ms || 2600);
  }

  /* ---------- What they say at a card table ---------- */
  // Short lines to go with the personas' own (src/engine/bots/personas.js), by game and by what
  // happened. 'see-…' is said when somebody else did it. A line never says anything about a hand.
  var LINES = {
    'Nova-7': {
      hello: ['Hello, humans.', 'Systems online.', 'Booting up…'],
      palace: { burn: ['Pile not found.'], pickup: ['More data. Lovely.'], 'see-burn': ['Smoke detected.'], 'see-out': ['Impressive, human.'] },
      gin: { drawDiscard: ['Yes, that one.', 'Thank you. Noted.'], draw: ['One card, please.'], undercut: ['You knocked. I answered.'], 'see-gin': ['Well computed.'], 'see-knock': ['Who is there?'], 'see-undercut': ['That will leave a mark.'] },
      holdem: { raise: ['A small increase.', 'My face shows nothing.'], call: ['Matched.'], check: ['Check. Blink. Check.'], allIn: ['All of it. Beep.'], 'see-allin': ['Fan speed: maximum.'], 'see-win': ['Well played. Logged.'], lose: ['That was a rounding error.'] },
      sjuan: { pass: ['Pass. Politely.', 'Waiting is also a move.'], play: ['Next in line.'], stuck: ['Please stand by.'], 'see-out': ['Impressive, human.'] },
    },
    Glitch: {
      hello: ['W-w-where am I??', 'H3LLO W0RLD!', 'Is this the cl-cl-cloud?'],
      palace: { burn: ['Is it h-h-hot in here?'], pickup: ['Free cards! Wait…'], 'see-burn': ['Ooooh, fire!'], 'see-out': ['Take me with you!'] },
      gin: { drawDiscard: ['Finders keepers!'], draw: ['Mystery card! Wheee!'], undercut: ['Haha! …was that me?'], 'see-gin': ['Gin? I only drink oil.'], 'see-knock': ['Aaah! Who knocked?!'], 'see-undercut': ['Plot twist!'] },
      holdem: { raise: ['Poker face: lo-lo-loading.'], call: ['Me too! Me too!'], check: ['Check check. Is this on?'], allIn: ['What does this button do?!'], 'see-allin': ['I need a new f-f-fuse!'], 'see-win': ['So shiny! Can I hold one?'], lose: ['Ctrl+Z! Ctrl+Z!'] },
      sjuan: { pass: ['P-p-pass!', 'Pass the… what? Pass!'], stuck: ['Have you tried a reboot?'], 'see-out': ['Take me with you!'] },
    },
    'Prof. Byte': {
      hello: ['Oh my… which way is up?', 'Ah. Cards. Splendid.'],
      palace: { burn: ['Mind your eyebrows.'], pickup: ['Homework. How nice.'], 'see-burn': ['Somebody open a window.'], 'see-out': ['Top of the class!'] },
      gin: { drawDiscard: ['I shall borrow this one.', 'Do not mind me.'], draw: ['Now, where are my glasses?'], undercut: ['Chapter nine: the undercut.'], 'see-gin': ['Remarkable. Full marks.'], 'see-knock': ['Come in, it is open!'], 'see-undercut': ['Oh dear, oh dear.'] },
      holdem: { raise: ['A little more, for science.'], call: ['I concur.'], check: ['Let us observe.'], allIn: ['Farewell, dear pension!'], 'see-allin': ['My poor old heart!'], 'see-win': ['Remarkable. Full marks.'], lose: ['Back to the blackboard.'] },
      sjuan: { pass: ['Pass the tea, please.', 'I pass. Do carry on.'], stuck: ['We shall need a bigger book.'], 'see-out': ['Top of the class!'] },
    },
    Turbo: {
      hello: ['WHOA, too fast!', 'Did I miss the start?', 'LET’S GO!'],
      palace: { burn: ['Hot lap!'], pickup: ['Extra luggage!'], 'see-burn': ['Hey, fire is MY thing!'], 'see-out': ['Rematch! Right now!'] },
      gin: { drawDiscard: ['Yoink! Next!'], draw: ['Quick, quick, quick!'], undercut: ['Passed you in the last bend!'], 'see-gin': ['Already?! I just sat down!'], 'see-knock': ['Hey! That was my line!'], 'see-undercut': ['Ouch! Photo finish!'] },
      holdem: { raise: ['Faster chips!'], call: ['Right behind you!'], check: ['Tick tock!'], allIn: ['No brakes!'], 'see-allin': ['NOW we are racing!'], 'see-win': ['Save some for me!'], lose: ['Flat tyre!'] },
      sjuan: { pass: ['Pass! Go go go!', 'Red light. Pass!'], stuck: ['Traffic jam!'], 'see-out': ['Rematch! Right now!'] },
    },
    Echo: {
      hello: ['…hello? Hello?', 'Where… am I?'],
      palace: { pickup: ['Mine… all mine…'], 'see-burn': ['Hot… hot…'], 'see-out': ['Bye… bye…'] },
      gin: { draw: ['One… one…'], 'see-gin': ['Gin… gin…'], 'see-knock': ['Knock… knock…'], 'see-undercut': ['Ouch… ouch…'] },
      holdem: { call: ['Call… call…'], check: ['Check… check…'], 'see-allin': ['All in… in…'], 'see-win': ['Wow… wow…'], lose: ['Oh… oh…'] },
      sjuan: { pass: ['Pass… pass…'], 'see-out': ['Bye… bye…'] },
    },
  };
  var lastLine = {}, heard = { by: '', text: '' };

  /** Everything a persona can say about something in a game. */
  function linesFor(p, game, kind) {
    if (kind === 'hello') return (LINES[p.name] || {}).hello || p.hello || [];   // short: five of them say it
    var q = p.quips || {}, own = kind === 'allin' ? 'allIn' : kind;
    var said = (game && q[game] && q[game][own]) || (Array.isArray(q[own]) ? q[own] : []);
    var more = (LINES[p.name] || {})[game] || {};
    return said.concat(more[own] || more[kind] || []);
  }
  /** One of them, never the one this robot, or the robot before it, said last. Null: nothing new to say. */
  function line(id, game, kind) {
    var p = root.SH && SH.aiPersona ? SH.aiPersona(id) : null;
    if (!p) return null;
    var pool = linesFor(p, game, kind);
    // Echo repeats the last word anybody else said.
    var word = p.name === 'Echo' && kind !== 'hello' && pool.length && heard.by !== id && (heard.text.match(/[A-Za-z\u2019'-]{2,}/g) || []).pop();
    if (word) pool = [word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() + '\u2026 ' + word.toLowerCase() + '\u2026'];
    pool = pool.filter(function (s) { return s !== lastLine[id] && s !== heard.text; });
    if (!pool.length) return null;
    var s = pool[Math.floor(Math.random() * pool.length)];
    lastLine[id] = s;
    heard = { by: id, text: s };
    return s;
  }

  function quip(id, gameKey, eventKey, seed, ms) {
    say(id, line(id, gameKey, eventKey), ms);
  }

  /* ---------- The entrance ---------- */
  // At the shared card table the entrance only moves (no filters, nothing endless): cheap on a TV.
  var ARRIVE = {
    boot: [{ opacity: 0, transform: 'scale(1, .04)' }, { opacity: 1, transform: 'scale(1, 1.1)', offset: 0.22 }, { transform: 'none', offset: 0.32 }, { transform: 'none', offset: 0.55 }, { transform: 'scaleX(-1)', offset: 0.62 }, { transform: 'scaleX(-1)', offset: 0.8 }, { transform: 'none', offset: 0.87 }, { transform: 'none' }],
    glitch: [{ opacity: 0, transform: 'translate(-30%, 4%) skewX(14deg)' }, { opacity: 1, transform: 'translate(18%, -6%)', offset: 0.1 }, { transform: 'translate(-10%, 6%) scale(1.15, .85)', offset: 0.2 }, { transform: 'translate(14%, 0) skewX(-18deg)', offset: 0.28 }, { transform: 'none', offset: 0.4 }, { transform: 'none', offset: 0.6 }, { transform: 'translate(8%, 0) skewX(10deg)', offset: 0.64 }, { transform: 'none', offset: 0.68 }, { transform: 'none' }],
    dizzy: [{ opacity: 0, transform: 'translateY(-110%) rotate(-30deg)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { transform: 'rotate(20deg)', offset: 0.34 }, { transform: 'rotate(-14deg)', offset: 0.5 }, { transform: 'rotate(8deg)', offset: 0.66 }, { transform: 'rotate(-4deg)', offset: 0.82 }, { transform: 'none' }],
    zoom: [{ opacity: 0, transform: 'translateX(-60vw) scale(1.5, .7)' }, { opacity: 1, transform: 'translateX(30%) scale(.9, 1.1)', offset: 0.22 }, { transform: 'none', offset: 0.34 }, { transform: 'rotate(360deg)', offset: 0.6 }, { transform: 'rotate(360deg)' }],
  };
  function arrive(face, lost, kind) {
    face.style.filter = 'none';
    face.style.transformOrigin = '50% 90%';
    lost.style.animation = 'none';
    if (!face.animate || (typeof tcReducedMotion === 'function' && tcReducedMotion())) return;
    face.animate(ARRIVE[kind] || ARRIVE.boot, { duration: 2400, easing: 'ease-out', fill: 'backwards' });
    lost.animate([{ opacity: 0, transform: 'translateY(30%) rotate(-12deg)' }, { opacity: 0, offset: 0.5 }, { opacity: 1, transform: 'translateY(-10%) rotate(12deg)' }], { duration: 1800, fill: 'backwards' });
  }

  function entrance(id, index, light) {
    var p = root.SH && SH.aiPersona ? SH.aiPersona(id) : null;
    var seat = findSeat(id);
    if (!p || !seat) return;
    var r = seat.getBoundingClientRect();
    if (!r.width && !r.height) return;
    var el = document.createElement('div');
    el.className = 'ai-intro' + (light ? '' : ' ai-intro-' + (p.entrance || 'boot'));
    el.style.left = (r.left + r.width / 2).toFixed(0) + 'px';
    el.style.top = (r.top + r.height / 2).toFixed(0) + 'px';
    el.setAttribute('aria-hidden', 'true');

    var face = document.createElement('div');
    face.className = 'ai-intro-face';
    var lost = document.createElement('span');
    lost.className = 'ai-intro-lost';
    lost.textContent = p.entrance === 'dizzy' ? '💫' : '❓';

    if (typeof createAiRobot === 'function') {
      face.classList.add('ai-intro-rig');
      var rig = typeof aiRobot === 'function' ? aiRobot(p.name, p.entrance || 'boot') : createAiRobot(p.entrance || 'boot');
      rig.pose({ mood: 'calm' });
      face.appendChild(rig.el);
    } else {
      face.textContent = p.avatar || '🤖';
    }
    face.appendChild(lost);

    var nameEl = document.createElement('div');
    nameEl.className = 'ai-intro-name';
    nameEl.textContent = p.name;

    el.appendChild(face);
    el.appendChild(nameEl);
    document.body.appendChild(el);
    if (light) arrive(face, lost, p.entrance);   // and the table itself says hello, beside the name
    else setTimeout(function () { say(id, p.hello[index % p.hello.length], 3200); }, 900);
    setTimeout(function () { el.remove(); }, 4300);
  }

  /** They come in, once a game. o.light: the cheap way, for the shared card table. */
  function intro(players, o) {
    if (introDone) return;
    introDone = true;
    var ids = (players || []).map(function (pl) { return typeof pl === 'string' ? pl : pl.playerId; })
      .filter(function (id) { return root.SH && SH.aiPersona && SH.aiPersona(id); });
    ids.forEach(function (id, i) {
      setTimeout(function () { entrance(id, i, !!(o && o.light)); }, 300 + i * 850);
    });
  }

  /**
   * Mounts each bot's live SVG robot rig into a `.ai-seat-slot` (or `.tc-seat-av`) inside its seat element.
   * `moodFn(id)` can return `{ mood: 'calm'|'worried', arm: 0..1, boost: 0..1 }`.
   */
  function mountSeats(rootEl, players, moodFn) {
    if (!rootEl || typeof createAiRobot !== 'function') return;
    (players || []).forEach(function (pl) {
      var id = typeof pl === 'string' ? pl : pl.playerId;
      var p = root.SH && SH.aiPersona ? SH.aiPersona(id) : null;
      if (!p) return;
      var esc = root.CSS && CSS.escape ? CSS.escape(id) : String(id);
      var seat = rootEl.querySelector('[data-player-id="' + esc + '"]');
      if (!seat) return;
      var slot = seat.querySelector('.ai-seat-slot, .tc-seat-av');
      if (!slot) return;
      slot.textContent = '';
      slot.classList.add('ai-seat-rig');
      var rig = typeof aiRobot === 'function' ? aiRobot(p.name, p.entrance || 'boot') : createAiRobot(p.entrance || 'boot');
      var pose = typeof moodFn === 'function' ? (moodFn(id) || { mood: 'calm' }) : { mood: 'calm' };
      rig.pose(pose);
      slot.appendChild(rig.el);
    });
  }

  function reset() {
    introDone = false;
    lastLine = {};
    heard = { by: '', text: '' };
    Object.keys(bubbles).forEach(function (k) {
      if (bubbles[k]) bubbles[k].remove();
      delete bubbles[k];
    });
    document.querySelectorAll('.ai-bubble, .ai-intro').forEach(function (el) { el.remove(); });
  }

  root.SH = root.SH || {};
  root.SH.aiStage = {
    say: say,
    quip: quip,
    line: line,
    linesFor: linesFor,
    intro: intro,
    mountSeats: mountSeats,
    reset: reset,
  };
})(window);
