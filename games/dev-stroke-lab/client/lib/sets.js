// Stroke Lab: what the player is asked to do, in order. Shared by the phone and the TV.
// cues: what to do in each stroke's time, for the sets where that changes. The sets up to `last` are a
// recording of their own; the ones after it were recorded before and can be left out.
(function () {
  'use strict';
  const times = (n, ...kinds) => Array.from({ length: n }, (_, i) => kinds[i % kinds.length]);
  window.SH_STROKE_SETS = [
    { id: 'fh-chop', title: 'Forehand chop', how: 'Standing. Cut down under the ball with the glass side', side: 'glass', strokes: times(6, 'fh-chop') },
    { id: 'bh-chop', title: 'Backhand chop', how: 'Standing. Cut down under the ball with the back', side: 'back', strokes: times(6, 'bh-chop') },
    { id: 'stand-smash', title: 'Smash', how: 'Standing. Hard, from above. The glass side meets the ball', side: 'glass', strokes: times(8, 'smash') },
    { id: 'hold', title: 'Hold it there', how: 'Move the phone like a racket on the first tone, then keep it still', side: 'both', strokes: ['hold-right', 'hold-ready', 'hold-left', 'hold-ready', 'hold-up', 'hold-ready', 'hold-low', 'hold-ready'], cues: ['Far to the right', 'Back to ready', 'Far to the left', 'Back to ready', 'High up', 'Back to ready', 'Down low', 'Back to ready'] },
    { id: 'slow', title: 'Turn slowly', how: 'Take the whole time for each turn', side: 'both', strokes: ['slow-glass', 'slow-back', 'slow-glass', 'slow-back'], cues: ['Glass towards the TV', 'Back towards the TV', 'Glass towards the TV', 'Back towards the TV'] },
    { id: 'sit-fh', title: 'Sitting: forehand', how: 'Sit down on the sofa. Normal strokes with the glass side', side: 'glass', strokes: times(6, 'fh') },
    { id: 'sit-bh', title: 'Sitting: backhand', how: 'Still sitting. Normal strokes with the back', side: 'back', strokes: times(6, 'bh') },
    { id: 'sit-smash', title: 'Sitting: smash', how: 'Still sitting. Hard, from above, with the glass side', side: 'glass', strokes: times(6, 'smash'), last: true },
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
