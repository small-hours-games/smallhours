// Ping Pong: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  /** The table with the place behind it. A wide button cuts off the top and the bottom of it. */
  const scene = (sky, more) => `<svg viewBox="0 6 80 36" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="80" height="44" fill="${sky}"/>${more}<path d="M18 31h44l5 6H13z" fill="#1d6fd1"/><path d="M13 37h54" stroke="#fff" stroke-width="1.6"/><path d="M38.5 27h3v10h-3z" fill="#fff"/><path d="M18 38v6M62 38v6" stroke="#0b1530" stroke-width="2"/></svg>`;
  const PLACES = [
    ['surprise', trKey('Surprise##pingpong'), trKey('Any place'), () => '<svg viewBox="0 6 80 36" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#38bdf8" d="M0 0h20v44H0z"/><path fill="#facc15" d="M20 0h20v44H20z"/><path fill="#fb7185" d="M40 0h20v44H40z"/><path fill="#a78bfa" d="M60 0h20v44H60z"/><circle cx="40" cy="24" r="13" fill="#0b1530"/><text x="40" y="31" text-anchor="middle" font-size="20" font-weight="700" fill="#fff">?</text></svg>'],
    ['hall', trKey('Hall##pingpong'), trKey('A big crowd'), () => scene('#16204a', '<path d="M0 26 12 6h56l12 20v18H0z" fill="#24316b"/><path d="M12 6h56l4 7H8z" fill="#33438a"/><path d="M20 3h10v3H20zM50 3h10v3H50z" fill="#fef3c7"/><path d="M0 34h80v10H0z" fill="#b3353f"/>')],
    ['rooftop', trKey('Rooftop##pingpong'), trKey('City at night'), () => scene('#1b1440', '<circle cx="66" cy="16" r="5" fill="#fde68a"/><path d="M0 18h10v-6h9v9h8V9h10v12h9v-7h9v5h9v-4h16v29H0z" fill="#3b2a78"/><path d="M12 15h2v2h-2zM30 13h2v2h-2zM30 18h2v2h-2zM50 17h2v2h-2zM68 19h2v2h-2z" fill="#facc15"/><path d="M0 33h80v11H0z" fill="#57534e"/>')],
    ['beach', trKey('Beach##pingpong'), trKey('At sunset'), () => scene('#7dd3fc', '<circle cx="13" cy="16" r="5" fill="#fef08a"/><path d="M0 17h80v10H0z" fill="#0ea5b7"/><path d="M0 26h80v18H0z" fill="#f5d58f"/>')],
  ];
  const LEVELS = [['easy', trKey('Easy'), trKey('Slow and kind')], ['normal', trKey('Normal'), trKey('A fair fight')], ['hard', trKey('Hard'), trKey('Fast balls')]];

  const group = (key, title, list, config, start) => ({
    key, title, value: list.some(o => o[0] === config[key]) ? config[key] : start,
    choices: list.map(([value, label, note, picture]) => ({ value, label: tr(label), note: tr(note), ...(picture ? { picture: picture() } : {}) })),
  });

  // Two people play each other: the level is the computer's.
  SH.gameOptions('pingpong', (config, { players }) => [
    group('place', tr('Place##pingpong'), PLACES, config, 'surprise'),
    ...(players > 1 ? [] : [group('level', tr('Computer'), LEVELS, config, 'normal')]),
  ]);
})();
