// The cogwheel: language and board style for the whole room, on the TV and on every phone.
// Anyone in the room may change them. A tap sends the choice; the buttons follow what the room
// says back (LOBBY_UPDATE), so all screens agree.
//
//   const settings = SH.createSettings({ send, ready });   // ready(): may this screen change the room now?
//   settings.open(); settings.close(); settings.sync();     // sync after SH.applySettings
//   settings.key(event) -> true when it used the key (arrows, OK and Escape from a remote or a keyboard)

(function (root) {
  const SH = root.SH = root.SH || {};

  // Language names stay in their own language, so everyone finds theirs.
  const GROUPS = [
    { name: 'language', title: 'Language', options: [['en', 'English'], ['sv', 'Svenska']] },
    { name: 'simpleTiles', title: 'Game board', options: [[false, 'Pictures'], [true, 'One colour']] },
  ];

  function createSettings({ send, ready = () => true, doc = root.document }) {
    let sheet = null;
    let before = null;   // where the focus was

    function make(tag, className, parent) {
      const el = doc.createElement(tag);
      if (className) el.className = className;
      if (parent) parent.appendChild(el);
      return el;
    }
    const buttons = () => [...sheet.querySelectorAll('button')];

    function build() {
      sheet = make('div', 'settings-sheet');
      make('div', 'settings-shade', sheet).addEventListener('click', close);
      const panel = make('div', 'settings-panel', sheet);
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'settingsTitle');
      const title = make('h2', '', panel);
      title.id = 'settingsTitle';
      SH.say(title, 'Settings');
      SH.say(make('p', 'settings-lead', panel), 'For everyone in the room, on the TV and the phones.');
      for (const group of GROUPS) {
        const box = make('div', 'settings-group', panel);
        box.setAttribute('role', 'group');
        const label = make('h3', '', box);
        label.id = 'settings-' + group.name;
        box.setAttribute('aria-labelledby', label.id);
        SH.say(label, group.title);
        const row = make('div', 'settings-row', box);
        for (const [value, text] of group.options) {
          const button = make('button', 'settings-option', row);
          button.type = 'button';
          button.dataset.setting = group.name;
          button.dataset.value = String(value);
          SH.say(button, text);
          button.addEventListener('click', () => {
            if (ready()) send({ type: 'SET_ROOM_SETTINGS', settings: { [group.name]: value } });
          });
        }
        if (group.name === 'language') {
          SH.say(make('p', 'settings-note', box), 'The quiz questions and the quiz host follow from the next game. Some games are only in English so far.');
        }
      }
      const done = make('button', 'settings-done', panel);
      done.type = 'button';
      SH.say(done, 'Done');
      done.addEventListener('click', close);
      doc.body.appendChild(sheet);
    }

    function sync() {
      if (!sheet) return;
      const now = SH.settings();
      for (const button of sheet.querySelectorAll('.settings-option')) {
        button.setAttribute('aria-pressed', String(String(now[button.dataset.setting]) === button.dataset.value));
        button.disabled = !ready();
      }
    }

    function open() {
      if (!sheet) build();
      before = doc.activeElement;
      sheet.hidden = false;
      sync();
      (sheet.querySelector('.settings-option[aria-pressed="true"]:not([disabled])') || sheet.querySelector('.settings-done')).focus();
    }
    function close() {
      if (!sheet || sheet.hidden) return false;
      sheet.hidden = true;
      try { before?.focus?.({ preventScroll: true }); } catch { /* it is gone */ }
      return true;
    }
    const isOpen = () => !!sheet && !sheet.hidden;

    /** Rows of buttons: left and right along a row, up and down between them. */
    function key(e) {
      if (!isOpen()) return false;
      if (e.key === 'Escape') { e.preventDefault(); close(); return true; }
      const at = doc.activeElement;
      if (e.key === 'Tab') {
        // The focus stays in the dialog.
        const all = buttons().filter(b => !b.disabled);
        const end = e.shiftKey ? all[0] : all[all.length - 1];
        if (at === end || !sheet.contains(at)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0]).focus(); }
        return true;
      }
      const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
      if (!step) return false;
      e.preventDefault();
      const rows = [...sheet.querySelectorAll('.settings-row')].map(r => [...r.children]).concat([[sheet.querySelector('.settings-done')]]);
      const row = Math.max(0, rows.findIndex(r => r.includes(at)));
      const column = Math.max(0, rows[row].indexOf(at));
      const nextRow = rows[Math.max(0, Math.min(rows.length - 1, row + step[0]))];
      const pressed = step[0] ? nextRow.find(b => b.getAttribute('aria-pressed') === 'true') : null;
      (pressed || nextRow[Math.max(0, Math.min(nextRow.length - 1, column + step[1]))]).focus();
      return true;
    }

    return { open, close, sync, key, isOpen };
  }

  SH.createSettings = createSettings;
})(typeof window === 'undefined' ? globalThis : window);
