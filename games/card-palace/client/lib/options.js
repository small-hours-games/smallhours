// Palace: its settings in the lobby, for the phones and the TV (see SH.gameOptions in public/js/game-api.js).
SH.gameOptions('card-palace', (config, { players }) => {
  // Six players need 54 cards, so they start at two decks (setup in rules.js does the same).
  const decks = players > 5 ? [2, 4] : [1, 2, 4];
  return [{
    key: 'decks', title: tr('Decks'), value: decks.includes(config.decks) ? config.decks : decks[0],
    choices: decks.map(n => ({ value: n, label: tr(n > 1 ? '{n} decks' : '{n} deck', { n }), note: tr('{n} cards', { n: 52 * n }) })),
  }];
});
