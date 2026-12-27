// The visit to PayPal's own page, where the parent approves an account. They leave the app and come
// back on /dashboard/subscription/paypal, which needs to know where they were.

const RETURN_KEY = "tibyan.paypal.return.v1";

/** PayPal's pages, or this app itself (the API's pretend PayPal on a developer's computer). */
export function isPayPalPage(address: string, origin = window.location.origin): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.origin === origin) return true;
  return url.protocol === "https:" && /(^|\.)paypal\.com$/.test(url.hostname);
}

/** Opens PayPal's page. False when the address is not PayPal's, and then nothing opens. */
export function goToPayPal(address: string, returnTo: string): boolean {
  if (!isPayPalPage(address)) return false;
  try {
    sessionStorage.setItem(RETURN_KEY, returnTo);
  } catch {
    // Storage is blocked: the parent comes back to the payment methods instead
  }
  window.location.assign(address);
  return true;
}

/** The page the parent left, only when it is one of the Subscription pages. */
export function pageBeforePayPal(home: string): string {
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    // As above
  }
  return kept?.startsWith(`${home}/`) ? kept : `${home}/payment-methods`;
}
