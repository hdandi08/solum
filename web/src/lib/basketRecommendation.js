import { canAddBasketItem, PRODUCT_BUNDLES, PRODUCT_OFFERS, productBasketTotals } from './productBasket.js';

const MAX_KIT_UPGRADE_PENCE = 2000;

const PAIRINGS = [
  { with: ['02', '05'], id: '06', reason: 'Press the oil into damp skin after rinsing to finish your weekly reset.' },
  { with: ['01', '03'], id: '07', reason: 'Follow your wash with fast-absorbing hydration after towelling.' },
  { with: ['01', '08'], id: '07', reason: 'Follow your shower with fast-absorbing hydration after towelling.' },
  { with: ['03'], id: '01', reason: 'Use the wash with the cloth to cleanse across your back.' },
  { with: ['08'], id: '01', reason: 'Add a gentle body wash for the rest of your shower.' },
  { with: ['05'], id: '02', reason: 'Add the exfoliating step to your weekly reset.' },
  { with: ['02'], id: '05', reason: 'Add Moroccan rhassoul clay to your weekly reset.' },
  { with: ['06'], id: '05', reason: 'Use the clay before pressing the oil into damp skin.' },
  { with: ['11'], id: '05', reason: 'Mix your rhassoul clay mask straight in the bowl.' },
  { with: ['04'], id: '01', reason: 'Follow your scalp cleanse with a gentle full-body wash.' },
  { with: ['07'], id: '01', reason: 'Pair your after-shower lotion with the cedarwood and vetiver body wash.' },
  { with: ['01'], id: '03', reason: 'Use it with your wash to reach across your back.' },
];

export function basketRecommendation(basket, promo) {
  const order = productBasketTotals(basket, promo);
  const packaged = order.items.filter(item => item.isKit || item.bundleLabel);
  const loose = order.items.filter(item => !item.isKit && !item.bundleLabel);
  const products = new Set(order.items.flatMap(item => item.numbers));

  function suggest(id, removeIds, reason) {
    const offer = PRODUCT_OFFERS[id];
    const removedNumbers = removeIds.flatMap(source => PRODUCT_OFFERS[source].numbers);
    const removedProducts = new Set(removedNumbers);
    // A replacement must preserve the products and quantities in the lines it removes.
    if (removedProducts.size !== removedNumbers.length || removedNumbers.some(number => !offer.numbers.includes(number))) return null;
    const remaining = order.items.filter(item => !removeIds.includes(item.id));
    const extraIds = offer.numbers.filter(number => !removedProducts.has(number));
    if (remaining.some(item => item.numbers.some(number => extraIds.includes(number)))) return null;
    const nextBasket = Object.fromEntries(remaining.map(item => [item.id, item.quantity]));
    if (!canAddBasketItem(nextBasket, id)) return null;
    nextBasket[id] = (nextBasket[id] ?? 0) + 1;
    const nextOrder = productBasketTotals(nextBasket, promo);

    return {
      id,
      removeIds,
      extraIds,
      reason,
      nextBasket,
      totalPence: nextOrder.totalPence,
      differencePence: nextOrder.totalPence - order.totalPence,
      unlocksFreeDelivery: order.deliveryPence > 0 && nextOrder.deliveryPence === 0,
    };
  }

  function swap(id, base) {
    const included = PRODUCT_OFFERS[id].numbers;
    const alreadyInBase = base?.numbers ?? [];
    const matching = loose.filter(item => included.includes(item.id) && !alreadyInBase.includes(item.id));
    // A multi-buy can represent spares or gifts, so leave those selections intact.
    if (matching.some(item => item.quantity !== 1)) return null;
    const removeIds = [...(base ? [base.id] : []), ...matching.map(item => item.id)];
    return removeIds.length ? suggest(id, removeIds) : null;
  }

  function boxedUpgrade(base) {
    const targets = products.has('06') || products.has('11') ? ['ritual', 'ground'] : ['ground'];
    return targets.map(id => swap(id, base)).find(candidate =>
      candidate && (base || candidate.removeIds.length >= 4) && candidate.differencePence <= MAX_KIT_UPGRADE_PENCE);
  }

  if (packaged.length > 1 || packaged.some(item => item.quantity !== 1)) return null;
  const [base] = packaged;
  if (base?.id === 'ritual') return null;
  if (base?.id === 'ground') return swap('ritual', base);
  if (base) return boxedUpgrade(base) ?? null;

  const kit = boxedUpgrade();
  const savings = [kit, ...Object.keys(PRODUCT_BUNDLES).map(id => swap(id))]
    .filter(candidate => candidate && candidate.removeIds.length >= 2 && candidate.differencePence <= 0)
    .sort((first, second) => first.differencePence - second.differencePence);
  if (savings.length) return savings[0];
  if (kit) return kit;

  const pair = PAIRINGS.find(({ with: items, id }) => items.every(item => products.has(item)) && !products.has(id));
  return pair ? suggest(pair.id, [], pair.reason) : null;
}
