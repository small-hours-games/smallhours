// Small Hours - The sense kit: what a phone can feel, hear and see, ready for any game.
//
//   var sense = await SH.sense.load('swing', 'point');     // fetches /js/sense/swing.js and /js/sense/point.js once
//   var swing = SH.sense.swing({ onSwing: function (s) {} });  // each file documents its own calls at its top
//
// A file in public/js/sense/ adds itself with SH.sense.add('swing', make). Its maths runs without a page, so that
// recordings from real phones can be played through it in Node (module.exports). It is loaded on demand: a phone
// that plays cards never fetches it. Which senses are proven on real phones is said at the top of each file.
(function () {
  'use strict';
  var waiting = {};
  var sense = {
    add: function (name, make) { sense[name] = make; },
    load: function () {
      return Promise.all(Array.prototype.map.call(arguments, function (name) {
        if (!/^[a-z]{2,20}$/.test(name) || name === 'load' || name === 'add') return Promise.reject(new Error('no such sense: ' + name));
        if (sense[name]) return Promise.resolve();
        return waiting[name] = waiting[name] || new Promise(function (ok, no) {
          var s = document.createElement('script');
          s.src = '/js/sense/' + name + '.js';
          s.onload = function () { if (sense[name]) ok(); else no(new Error(name + ' did not start')); };
          s.onerror = function () { delete waiting[name]; s.remove(); no(new Error(name + ' could not be fetched')); };
          document.head.appendChild(s);
        });
      })).then(function () { return sense; });
    },
  };
  if (typeof SH !== 'undefined') SH.sense = sense;
  if (typeof module !== 'undefined' && module.exports) module.exports = sense;
})();
