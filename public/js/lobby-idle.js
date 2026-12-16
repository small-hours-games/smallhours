// Empty-lobby etiquette for the TV: after `minutes` without lobby activity (a join,
// vote, chat or game), call onIdle(true) so the lobby music goes quiet, and
// onIdle(false) on the next activity. Configured from /admin (/api/lobby-idle).
function createLobbyIdle(onIdle) {
  let config = { enabled: false, minutes: 10 };
  let timer = null;
  let idle = false;

  function setIdle(value) {
    if (value === idle) return;
    idle = value;
    onIdle(value);
  }

  function arm() {
    clearTimeout(timer);
    timer = null;
    if (!config.enabled) return;
    timer = setTimeout(() => setIdle(true), config.minutes * 60000);
  }

  return {
    configure(next) {
      config = {
        enabled: next?.enabled === true,
        minutes: Number(next?.minutes) > 0 ? Number(next.minutes) : 10,
      };
      if (!config.enabled) setIdle(false);
      arm();
    },
    activity() {
      setIdle(false);
      arm();
    },
    get idle() { return idle; },
  };
}
