// Runs before the app, from a root-absolute URL so it loads on any path.
(function () {
  var line = /\bLine\//i.test(navigator.userAgent);

  // The bare home page opened inside LINE's in-app browser, as when the site's address is shared
  // in a chat: ask LINE to open it in the phone's own browser. A page with a hash route is left
  // alone, so LINE Login's return to /#/login and moving around inside the app stay in LINE.
  if (line && location.pathname === '/' && !location.hash && !/[?&]openExternalBrowser=/.test(location.search)) {
    location.replace('/' + (location.search ? location.search + '&' : '?') + 'openExternalBrowser=1');
    return;
  }

  // Short share links: /s/<shop>[/<menu item>] and /m/<listing>. A static host answers them with
  // the app shell, whose relative asset URLs would then point under /s/… or /m/… and fail to load.
  // Go to the app's hash route at the root instead, asking LINE to open the phone's own browser.
  var match = /^\/(s\/[0-9a-f]{8}(?:\/[0-9a-f]{8})?|m\/[0-9a-f]{8})\/?$/i.exec(location.pathname);
  if (!match) return;
  location.replace('/' + (line ? '?openExternalBrowser=1' : '') + '#/' + match[1].toLowerCase());
})();
