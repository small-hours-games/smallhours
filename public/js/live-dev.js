// Only on the TV page of a development server (npm run dev): start the running game again, on the
// version that is live now. A game that is played keeps its own version, so a change shows up here
// or with the next game.
(function () {
  'use strict';
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = '↻ Restart game (R)';
  button.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:4px 10px;border:0;border-radius:8px;background:#0b1530;color:#fff;font:12px sans-serif;opacity:.75;cursor:pointer';
  function restart() { button.blur(); send({ type: 'DEV_RESTART_GAME' }); }
  button.addEventListener('click', restart);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) restart();
  });
  document.body.appendChild(button);
})();
