import { capture, fbAddToCart, ttqAddToCart } from './analytics';
import { resolveAddToCart } from './addToCart';
import { isOfferPercent } from './kitOrder.js';
import { BUY_FROM_SITE, guidedCheckoutAttribution, navigateToBuy } from './buyLanding.js';

// The storefront and welcome step can represent the same selection. A quantity
// increase in checkout is a separate addition and reports just the added units.
export function trackAddToCart(kitId, attribution, { promo, quantity = 1, cartEdit = false } = {}) {
  const payload = resolveAddToCart(kitId);
  if (!payload) return false;
  if (!cartEdit) {
    const key = `solum_atc_fired_${payload.kitId}`;
    try {
      if (sessionStorage.getItem(key) === '1') return false;
      sessionStorage.setItem(key, '1');
    } catch { /* Storage is optional. */ }
  }
  const discount = promo?.valid && isOfferPercent(promo.discount_percent) ? promo.discount_percent : 0;
  const value = Math.round(payload.value * quantity * (100 - discount)) / 100;
  capture('add_to_cart', { ...attribution, kit_id: payload.kitId, kit_name: payload.kitName, value, quantity });
  if (quantity === 1) fbAddToCart(payload.kitId, payload.kitName, value);
  else fbAddToCart(payload.kitId, payload.kitName, value, quantity);
  ttqAddToCart(payload.kitId, payload.kitName, value);
  return true;
}

// Record the explicit AddToCart before opening checkout. Preserve native
// new-tab clicks and use a document navigation when Awin needs isolation.
export function buyClick(e, navigate, href, kitId, state = BUY_FROM_SITE, promo) {
  trackAddToCart(kitId, guidedCheckoutAttribution(state, kitId), { promo });
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  navigateToBuy(navigate, href, state);
}
