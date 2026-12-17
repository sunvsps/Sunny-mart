/** Makes LINE open a link in the phone's own browser (Safari/Chrome) instead of its in-app browser. */
export const EXTERNAL_BROWSER_PARAM = 'openExternalBrowser';

/** LINE's in-app browser. Google refuses to sign in there, and it can't install the app. */
export const inLineBrowser = (userAgent = navigator.userAgent) => /\bLine\//i.test(userAgent);

/** This page, opened by LINE in the phone's own browser. */
export function externalBrowserUrl(href = location.href) {
  const url = new URL(href);
  url.searchParams.set(EXTERNAL_BROWSER_PARAM, '1');
  return url.toString();
}

/** The phone's own browser, as the button names it. */
export const externalBrowserName = (userAgent = navigator.userAgent) => (/Android/i.test(userAgent) ? 'Chrome' : 'Safari');

/** After someone chooses to stay in LINE, the explaining sheet waits this long before showing again. */
export const LINE_SHEET_PAUSE_MS = 7 * 24 * 60 * 60 * 1000;
export const LINE_SHEET_KEY = 'line-sheet-dismissed-at';

/** Whether to show the explaining sheet, given when it was last dismissed (ms, as stored). */
export function lineSheetDue(dismissedAt: string | null, now = Date.now()) {
  const at = Number(dismissedAt);
  return !dismissedAt || !Number.isFinite(at) || now - at >= LINE_SHEET_PAUSE_MS || at > now;
}
