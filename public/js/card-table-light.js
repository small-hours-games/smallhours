// The light on the shared TV table (public/js/card-table.js): it swings from the middle to the
// seat whose turn it is and stands still there. Painted once on a small canvas, so a TV only has
// to turn a finished picture.
(function (root) {
  'use strict';

  var W = 350, H = 210;   // half of its size on the table (700 x 420 u)
  function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }

  /** A soft cone from the left middle to the right, in a paler tone of the game's colour (#rrggbb). */
  function paint(canvas, color) {
    canvas.width = W; canvas.height = H;
    var g = canvas.getContext && canvas.getContext('2d');
    if (!g) return;
    var hex = /^#([0-9a-f]{6})$/i.exec(color), n = parseInt(hex ? hex[1] : 'facc15', 16);
    var rgb = [n >> 16, n >> 8 & 255, n & 255].map(function (v) { return Math.round(v * 0.72 + 255 * 0.28); });
    var img = g.createImageData(W, H), d = img.data;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var turn = Math.abs(Math.atan2(y - H / 2 + 0.5, x + 0.5)) * 180 / Math.PI, far = x / W;
      var i = (y * W + x) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2];
      d[i + 3] = Math.round(255 * 0.8 * (1 - smooth(0, 15, turn)) * smooth(0.1, 0.4, far) * (1 - smooth(0.68, 1, far)));
    }
    g.putImageData(img, 0, 0);
  }

  /** Returns aim(from, to, u, quiet): from and to are { x, y } in u; to = null puts it out. */
  function light(canvas, color, soon) {
    var angle = null, st = canvas.style;
    (soon || function (fn) { fn(); })(function () { paint(canvas, color); });   // some 40 ms on a TV
    return function (from, to, u, quiet) {
      canvas.classList.toggle('is-on', !!to);
      if (!to) return;
      var dx = to.x - from.x, dy = to.y - from.y, a = Math.atan2(dy, dx) * 180 / Math.PI, still = quiet || angle == null;
      if (angle != null) a = angle + ((a - angle) % 360 + 540) % 360 - 180;   // the short way round
      angle = a;
      if (still) st.transition = 'none';
      st.left = (from.x * u).toFixed(1) + 'px';
      st.top = (from.y * u).toFixed(1) + 'px';
      st.transform = 'rotate(' + a.toFixed(1) + 'deg) scaleX(' + (Math.hypot(dx, dy) / 700).toFixed(3) + ')';
      if (still) { void canvas.offsetWidth; st.transition = ''; }
    };
  }

  root.SH = root.SH || {};
  root.SH.cardTableLight = light;
})(typeof window !== 'undefined' ? window : globalThis);
