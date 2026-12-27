// Doodle Dash, shared by the phone and the TV: a drawing as the server sends it
// (two hex digits per number, strokes joined by ";") and how to paint one.
// Coordinates are 0–255 on both axes, whatever the size of the canvas.

var DoodleDraw = (function () {
  'use strict';

  function decode(text) {
    if (!text) return [];
    return text.split(';').map(function (s) {
      var out = [];
      for (var i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.slice(i, i + 2), 16));
      return out;
    });
  }

  // Make the canvas as sharp as the screen, at most 2x (a TV chip has little to spare).
  function fit(canvas) {
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var size = Math.max(1, Math.round(canvas.clientWidth * ratio));
    if (canvas.width !== size || canvas.height !== size) { canvas.width = size; canvas.height = size; }
    return size;
  }

  function paint(canvas, strokes, ink) {
    var size = fit(canvas);
    var ctx = canvas.getContext('2d');
    var k = size / 255;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = ink || '#0b1530';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(2, size / 60);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var s = 0; s < strokes.length; s++) {
      var p = strokes[s];
      if (p.length < 2) continue;
      if (p.length < 4) {
        ctx.beginPath();
        ctx.arc(p[0] * k, p[1] * k, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(p[0] * k, p[1] * k);
      for (var i = 2; i + 1 < p.length; i += 2) ctx.lineTo(p[i] * k, p[i + 1] * k);
      ctx.stroke();
    }
  }

  // What the AI says about a drawing: { word, chance } or nothing yet.
  function says(guess, solved) {
    if (solved) return tr('Got it!');
    if (!guess) return '…';
    if (guess.chance < 0.2) return 'Hmm…';
    return tr(guess.word) + (guess.chance < 0.5 ? '?' : '!');
  }

  return { decode: decode, paint: paint, says: says };
})();
