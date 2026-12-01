import { capture, fbAddToCart, ttqAddToCart } from './analytics';
import { resolveAddToCart } from './addToCart';
import { BUY_FROM_SITE, guidedCheckoutAttribution, navigateToBuy } from './buyLanding.js';

// Fires AddToCart (PostHog + Meta + TikTok) for an EXPLICIT kit button click.
// Dedup: at most once per kit per session. NEVER call from a page-load effect.
export function trackAddToCart(kitId, attribution) {
  const payload = resolveAddToCart(kitId);
  if (!payload) return false;
  const key = `solum_atc_fired_${payload.kitId}`;
  try { if (sessionStorage.getItem(key) === '1') return false; } catch { /* storage unavailable */ }
  try { sessionStorage.setItem(key, '1'); } catch { /* swallow */ }
  capture('add_to_cart', { ...attribution, kit_id: payload.kitId, kit_name: payload.kitName, value: payload.value });
  fbAddToCart(payload.kitId, payload.kitName, payload.value);
  ttqAddToCart(payload.kitId, payload.kitName, payload.value);
  return true;
}

// Record the explicit AddToCart before opening checkout. Preserve native
// new-tab clicks and use a document navigation when Awin needs isolation.
export function buyClick(e, navigate, href, kitId, state = BUY_FROM_SITE) {
  trackAddToCart(kitId, guidedCheckoutAttribution(state, kitId));
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  navigateToBuy(navigate, href, state);
}
