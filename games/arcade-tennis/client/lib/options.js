// Tennis: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
(function () {
  /** The court as its player sees it, in the colours of the place. */
  const scene = (sky, more, ground, court) => `<svg viewBox="0 0 80 50" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="${sky}" d="M0 0h80v50H0z"/>${more}<path fill="${ground}" d="M0 21h80v29H0z"/><path d="M29 23h22l19 24H10z" fill="${court}" stroke="#fff" stroke-width="1.3"/><path d="M40 26v21" stroke="#fff" stroke-width="1.1"/><path d="M13 28h54v6H13z" fill="#0b1530" opacity=".6"/><path d="M12 28h56" stroke="#fff" stroke-width="1.5"/><circle cx="40" cy="17" r="3" fill="#dcf52c"/></svg>`;
  const PLACES = [
    ['surprise', trKey('Surprise##tennis'), trKey('Any place'), () => '<svg viewBox="0 0 80 50" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#38bdf8" d="M0 0h20v50H0z"/><path fill="#a78bfa" d="M20 0h20v50H20z"/><path fill="#fb7185" d="M40 0h20v50H40z"/><path fill="#facc15" d="M60 0h20v50H60z"/><circle cx="40" cy="25" r="15" fill="#0b1530"/><text x="40" y="32" text-anchor="middle" font-size="21" font-weight="700" fill="#fff">?</text></svg>'],
    ['stadium', trKey('Stadium##tennis'), trKey('At night##tennis'), () => scene('#11183c', '<path d="M0 10l14 6h52l14-6v14H0z" fill="#33438a"/><path d="M0 15l14 4h52l14-4v2l-14 4H14L0 17z" fill="#5b6cc0"/><path d="M8 2h9v4H8zM63 2h9v4h-9z" fill="#fef3c7"/><path d="M12 6v7M68 6v7" stroke="#94a3b8"/>', '#234a9e', '#6141cc')],
    ['seaside', trKey('Seaside##tennis'), trKey('On clay'), () => scene('#fdba74', '<circle cx="60" cy="10" r="6" fill="#fff3c4"/><path fill="#1f9fb4" d="M0 15h80v9H0z"/><path d="M6 24V11M6 11l-5 2M6 11l5 2M6 11l-3-3M6 11l4-3" stroke="#14532d" stroke-width="1.8"/>', '#a8523a', '#c4643f')],
    ['city', trKey('City##tennis'), trKey('Fast balls'), () => scene('#a5d8ff', '<path d="M0 8h12v16H0zM14 4h11v20H14zM56 6h10v18H56zM68 10h12v14H68z" fill="#d97757"/><path d="M0 8l6-4 6 4zM56 6l5-4 5 4z" fill="#7c2d12"/><path d="M17 8h2v3h-2zM21 8h2v3h-2zM17 14h2v3h-2zM59 10h2v3h-2zM72 14h2v3h-2zM4 12h2v3H4z" fill="#fef3c7"/><circle cx="33" cy="17" r="6" fill="#2f9e60"/><circle cx="48" cy="18" r="5" fill="#2f9e60"/>', '#3d3c92', '#2c68cc')],
  ];
  const LEVELS = [['easy', trKey('Easy'), trKey('Slow and kind')], ['normal', trKey('Normal'), trKey('A fair fight')], ['hard', trKey('Hard'), trKey('Fast and wide')]];
  const LENGTHS = [['short', trKey('Short##tennis'), trKey('1 game##tennis')], ['normal', trKey('Normal'), trKey('First to 2 games')], ['long', trKey('Long##tennis'), trKey('First to 3 games')]];

  const group = (key, title, list, config, start) => ({
    key, title, value: list.some(o => o[0] === config[key]) ? config[key] : start,
    choices: list.map(([value, label, note, picture]) => ({ value, label: tr(label), note: tr(note), ...(key === 'length' ? { short: tr(note) } : {}), ...(picture ? { picture: picture() } : {}) })),
  });

  // Two people play each other: the level is the computer's.
  SH.gameOptions('tennis', (config, { players }) => [
    group('place', tr('Place##tennis'), PLACES, config, 'surprise'),
    ...(players > 1 ? [] : [group('level', tr('Computer'), LEVELS, config, 'normal')]),
    group('length', tr('Match##tennis'), LENGTHS, config, 'normal'),
  ]);
})();
