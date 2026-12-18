// App icon for the installed desktop app (Claude desktop app, "Install as app"). In a browser or
// a phone this resolves to nothing useful and the page's favicon / apple-touch-icon are used instead.
(async () => {
  try {
    const desktop = await claude.use('desktop');
    if (desktop && desktop.app && desktop.app.dock) await desktop.app.dock.setIcon('data:image/png;base64,@app-icon.png');
  } catch (e) { /* not in the desktop app: nothing to do */ }
})();
