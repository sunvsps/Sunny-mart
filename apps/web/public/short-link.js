// Short share links: /s/<shop>[/<menu item>], /m/<listing> and /go for the home page. A static host answers them with
// the app shell, whose relative asset URLs would then point under /s/… or /m/… and fail to load.
// Before anything else loads, go to the app's hash route at the root instead. Inside LINE's
// in-app browser, also ask LINE to open the page in the phone's own browser.
(function () {
  // The home page, for sharing: always ask LINE to open the phone's own browser.
  if (/^\/go\/?$/i.test(location.pathname)) return location.replace('/?openExternalBrowser=1');
  var match = /^\/(s\/[0-9a-f]{8}(?:\/[0-9a-f]{8})?|m\/[0-9a-f]{8})\/?$/i.exec(location.pathname);
  if (!match) return;
  var line = /\bLine\//i.test(navigator.userAgent);
  location.replace('/' + (line ? '?openExternalBrowser=1' : '') + '#/' + match[1].toLowerCase());
})();
