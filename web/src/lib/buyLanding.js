// Browser history state stays with this navigation, without marking shared ad URLs.
export const BUY_FROM_SITE = Object.freeze({ checkoutEntry: 'site' });

export function resolveBuyKit(value) {
  const kit = typeof value === 'string' ? value.toLowerCase() : '';
  return kit === 'ritual' || kit === 'ground' ? kit : null;
}

export function guidedCheckoutAttribution(state, kit) {
  const handoff = state?.guidedCheckout;
  if (kit && handoff?.kit === kit && typeof handoff.attribution?.guide_visit_id === 'string') return handoff.attribution;
  return undefined;
}
