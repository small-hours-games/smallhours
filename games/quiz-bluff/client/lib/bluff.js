// Bluff Quiz: what the TV and the phones do alike.
(function () {
  const nameOf = (names, id) => names?.[id] || tr('Player');

  SH.bluff = {
    /** All answers in capitals: otherwise a capital letter tells a player's lie from our truth. */
    upper: text => String(text ?? '').toLocaleUpperCase(),

    /** The fact before and after its gap. */
    halves(text) {
      const [before, after = ''] = String(text ?? '').split('____');
      return [before, after];
    },

    /** "Anna, Bo and Cy" */
    names(names, ids) {
      const list = ids.map(id => nameOf(names, id));
      if (list.length < 2) return list[0] || '';
      return tr('{names} and {last}', { names: list.slice(0, -1).join(', '), last: list[list.length - 1] });
    },

    /** Milliseconds into this phase, from the server's clock. */
    elapsed: msg => (msg.timeLeft == null ? Infinity : Math.max(0, (msg.timeTotal - msg.timeLeft) * 1000)),

    /** Who is still wanted before the game goes on. */
    waiting: msg => (msg.players || []).filter(id => !msg.done?.includes(id) && !msg.out?.includes(id)),
  };
})();
