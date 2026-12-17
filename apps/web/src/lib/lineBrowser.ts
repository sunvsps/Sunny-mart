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
