import { hasAwinMasterTag } from './awinMasterTag.js';

// Browser history state stays with this navigation, without marking shared ad URLs.
export const BUY_FROM_SITE = Object.freeze({ checkoutEntry: 'site' });
const BUY_HANDOFF = 'solum_buy_handoff';
const BUY_HANDOFF_TIMEOUT = 120_000;

export function navigateToBuy(navigate, href, state = BUY_FROM_SITE, { replace = false } = {}) {
  const browser = globalThis.window;
  if (!hasAwinMasterTag(browser?.document)) {
    navigate(href, replace ? { state, replace } : { state });
    return;
  }
  // Checkout needs its own document when Awin ran on the storefront. Keep the
  // selected funnel in this tab without appending tracking IDs to the URL.
  try { browser.sessionStorage.setItem(BUY_HANDOFF, JSON.stringify({ href, state, createdAt: Date.now() })); } catch { /* Checkout still opens. */ }
  if (replace) browser.location.replace(href);
  else browser.location.assign(href);
}

export function restoreBuyHandoff(browser = globalThis.window) {
  if (browser?.location.pathname !== '/buy') return;
  try {
    const { location, history, sessionStorage } = browser;
    const handoff = JSON.parse(sessionStorage.getItem(BUY_HANDOFF));
    sessionStorage.removeItem(BUY_HANDOFF);
    const href = location.pathname + location.search + location.hash;
    if (handoff?.href === href && handoff.state?.checkoutEntry === 'site' && Date.now() - handoff.createdAt < BUY_HANDOFF_TIMEOUT) {
      // BrowserRouter persists Location.state under usr in the history entry.
      history.replaceState({ ...history.state, usr: handoff.state }, '');
    }
  } catch { /* Direct checkout is available even without browser storage. */ }
}

export function resolveBuyKit(value) {
  const kit = typeof value === 'string' ? value.toLowerCase() : '';
  return kit === 'ritual' || kit === 'ground' ? kit : null;
}

export function guidedCheckoutAttribution(state, kit) {
  const handoff = state?.guidedCheckout;
  if (kit && handoff?.kit === kit && typeof handoff.attribution?.guide_visit_id === 'string') return handoff.attribution;
  return undefined;
}

// Explicit kit links, recovery URLs and affiliate checkout keep the payment page.
export function isDirectBuyShop(params) {
  return !['from', 'kit', 'items', 'resume', 'source'].some(key => params.has(key));
}
