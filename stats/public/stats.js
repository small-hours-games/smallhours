// The Statistics pages of /admin. The admin shell loads this file; the rest is fetched when somebody opens them.
(() => {
  let app = null;
  const load = () => app ||= import('/admin/stats-ui/app.js').then(m => m.createApp(window.SHAdmin)).catch(async () => {
    app = null;
    await window.SHAdmin.api('/admin/api/me');   // signed out: this goes to the login
    throw new Error('The statistics service does not answer. Games and rooms are not affected.');
  });
  let open = false;
  window.SHAdmin.page({
    id: 'statistics', title: 'Statistics', order: 60,
    async show(box) {
      open = true;
      const pages = await load();
      if (open) await pages.show(box);
    },
    hide() {
      open = false;
      app?.then(pages => { if (!open) pages.hide(); }).catch(() => {});
    },
  });
})();
