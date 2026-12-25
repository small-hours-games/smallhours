// Stroke Lab: what the player is asked to do, in order. Shared by the phone and the TV.
(function () {
  'use strict';
  const times = (n, ...kinds) => Array.from({ length: n }, (_, i) => kinds[i % kinds.length]);
  window.SH_STROKE_SETS = [
    { id: 'fh', title: 'Forehand', how: 'Normal strokes. The glass side meets the ball', side: 'glass', strokes: times(8, 'fh') },
    { id: 'bh', title: 'Backhand', how: 'Normal strokes. The back of the phone meets the ball', side: 'back', strokes: times(8, 'bh') },
    { id: 'fh-top', title: 'Forehand topspin', how: 'Low to high, brush up the ball with the glass side', side: 'glass', strokes: times(8, 'fh-top') },
    { id: 'bh-top', title: 'Backhand topspin', how: 'Low to high, brush up the ball with the back', side: 'back', strokes: times(8, 'bh-top') },
    { id: 'both', title: 'Forehand, backhand', how: 'Take turns, as in a rally. Forehand first', side: 'both', strokes: times(10, 'fh', 'bh') },
    { id: 'smash', title: 'Smash', how: 'Hard, from above. The glass side meets the ball', side: 'glass', strokes: times(6, 'smash') },
    { id: 'serve', title: 'Serve', how: 'A small lift to toss the ball, then hit it on the high tone', side: 'both', strokes: times(6, 'serve') },
    { id: 'none', title: 'No strokes', how: 'Stand ready and move about between balls. Don\u2019t hit', side: 'both', strokes: times(5, 'none') },
  ];
})();
