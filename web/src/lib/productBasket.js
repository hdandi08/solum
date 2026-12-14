import { isOfferPercent, KIT_UNIT_PENCE, MAX_KIT_QUANTITY } from './kitOrder.js';
import { KITS } from '../data/kits.js';
import { PRODUCTS } from '../data/products.js';
import { guidedDestination } from './guidedLanding.js';

export const PRODUCT_POSTAGE_PENCE = 430;
export const FREE_PRODUCT_DELIVERY_PENCE = 5000;
export const MAX_PRODUCT_QUANTITY = 10;
export const SHOP_BUNDLES_AND_KITS = 'Shop bundles and kits';

export const PRODUCT_BUNDLES = {
  starter: {
    name: 'Daily Shower Starter',
    bundleLabel: 'Value starter bundle',
    numbers: ['01', '07', '03', '08'],
    unitAmountPence: 4500,
  },
  'weekly-spa-reset': {
    name: 'Weekly Spa Reset',
    bundleLabel: 'At-home spa bundle',
    numbers: ['01', '07', '02', '05', '08'],
    unitAmountPence: 5500,
  },
};

export const BUNDLE_STARTING_PRICE_PENCE = Math.min(...Object.values(PRODUCT_BUNDLES).map(bundle => bundle.unitAmountPence));

export const PRODUCT_OFFERS = {
  ...Object.fromEntries(PRODUCTS.filter(product => !product.comingSoon && product.value > 0).map(product => [
    product.num,
    { numbers: [product.num], unitAmountPence: product.value * 100 },
  ])),
  ...PRODUCT_BUNDLES,
  ...Object.fromEntries(KITS.filter(kit => Object.hasOwn(KIT_UNIT_PENCE, kit.id)).map(kit => [
    kit.id,
    { name: kit.name, numbers: kit.productNums, image: kit.image, unitAmountPence: KIT_UNIT_PENCE[kit.id], isKit: true },
  ])),
};

export const bundlePackaging = 'Ships in standard packaging.';

export function basketBuyHref(search = '', { edit = false } = {}) {
  const params = new URLSearchParams(guidedDestination('/buy', search).split('?')[1]);
  params.set('from', 'basket');
  if (edit) params.set('edit', 'basket');
  return `/buy?${params}`;
}

export function normalizeProductBasket(basket) {
  if (!basket || typeof basket !== 'object' || Array.isArray(basket)) return {};
  let kitsRemaining = MAX_KIT_QUANTITY;
  return Object.fromEntries(Object.keys(PRODUCT_OFFERS).flatMap(id => {
    const quantity = basket[id];
    if (!Number.isSafeInteger(quantity) || quantity < 1) return [];
    const isKit = PRODUCT_OFFERS[id].isKit;
    const allowed = Math.min(quantity, isKit ? kitsRemaining : MAX_PRODUCT_QUANTITY);
    if (isKit) kitsRemaining -= allowed;
    return allowed > 0 ? [[id, allowed]] : [];
  }));
}

export function canAddBasketItem(basket, id) {
  if (!Object.hasOwn(PRODUCT_OFFERS, id)) return false;
  if (!PRODUCT_OFFERS[id].isKit) return (basket[id] ?? 0) < MAX_PRODUCT_QUANTITY;
  const kitQuantity = Object.keys(KIT_UNIT_PENCE).reduce((total, kitId) => total + (basket[kitId] ?? 0), 0);
  return kitQuantity < MAX_KIT_QUANTITY;
}

export function productBasketTotals(basket, promo) {
  const items = Object.entries(normalizeProductBasket(basket)).map(([id, quantity]) => {
    const offer = PRODUCT_OFFERS[id];
    return { id, quantity, ...offer, lineAmountPence: offer.unitAmountPence * quantity };
  });
  const subtotalPence = items.reduce((total, item) => total + item.lineAmountPence, 0);
  const quantity = items.reduce((total, item) => total + item.quantity, 0);
  const discountPence = promo?.valid && isOfferPercent(promo.discount_percent)
    ? Math.round(subtotalPence * promo.discount_percent / 100)
    : 0;
  const deliveryPence = subtotalPence > 0 && subtotalPence < FREE_PRODUCT_DELIVERY_PENCE ? PRODUCT_POSTAGE_PENCE : 0;
  return { items, quantity, subtotalPence, discountPence, deliveryPence, totalPence: subtotalPence - discountPence + deliveryPence };
}
