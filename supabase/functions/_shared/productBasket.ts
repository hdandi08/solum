import { ReservationError } from './checkoutReservation.ts';

export const BASKET_FLOW = 'product_basket_v1';
export const BASKET_DEV_REF = 'rodvvmfzkyjsqbufkjbc';
export const BASKET_PRODUCTION_REF = 'gvfptmjluxpngfjendbi';

type Offer = { name: string; price: number; products?: string[]; kit?: boolean };
const offers: Record<string, Offer> = {
  '01': { name: 'Skin Protect Body Wash', price: 1600, products: ['01'] },
  '02': { name: 'Italy Towel Mitt', price: 1000, products: ['02'] },
  '03': { name: 'Back Scrub Cloth', price: 1200, products: ['03'] },
  '04': { name: 'Scalp Massager', price: 1500, products: ['04'] },
  '05': { name: 'Atlas Clay Mask', price: 1800, products: ['05'] },
  '06': { name: 'Organic Argan Body Oil', price: 2800, products: ['06'] },
  '07': { name: 'Daily Restore Body Lotion', price: 2000, products: ['07'] },
  '08': { name: 'Intimate Cleansing Cloth', price: 800, products: ['08'] },
  '11': { name: 'Clay Mixing Bowl', price: 600, products: ['11'] },
  starter: { name: 'Daily Shower Starter', price: 4500, products: ['01','07','03','08'] },
  'weekly-spa-reset': { name: 'Weekly Spa Reset', price: 5500, products: ['01','07','02','05','08'] },
  ground: { name: 'GROUND', price: 6500, products: ['01','02','03','04','05','07','08'], kit: true },
  ritual: { name: 'RITUAL', price: 8500, products: ['01','02','03','04','05','06','07','08','11'], kit: true },
};

export function basketOfferPricePence(id: unknown) {
  return typeof id === 'string' && Object.hasOwn(offers, id) ? offers[id].price : undefined;
}

export function basketPaymentMode(env = (key: string) => Deno.env.get(key)): 'live' | 'test' | null {
  const url = env('SUPABASE_URL');
  const key = env('STRIPE_SECRET_KEY') ?? '';
  if (url === `https://${BASKET_DEV_REF}.supabase.co` && /^sk_test_/.test(key)) return 'test';
  if (url === `https://${BASKET_PRODUCTION_REF}.supabase.co` && /^sk_live_/.test(key)) return 'live';
  return null;
}

export function basketPaymentsEnabled(env = (key: string) => Deno.env.get(key)) {
  const mode = basketPaymentMode(env);
  return mode === 'test' || (mode === 'live' && env('PRODUCT_BASKET_CHECKOUT_ENABLED') === 'true');
}

export function quoteProductBasket(input: unknown, discountPercent = 0, promoCode: string | null = null) {
  const invalid = () => new ReservationError('invalid_basket', 400);
  if (!Array.isArray(input) || !input.length || input.length > Object.keys(offers).length) throw invalid();
  if (![0,10,15,20].includes(discountPercent)) throw invalid();
  const quantities = new Map<string, number>();
  for (const value of input) {
    if (!value || typeof value !== 'object' || Object.keys(value).some(key => !['id','quantity'].includes(key))) throw invalid();
    const { id, quantity } = value;
    if (typeof id !== 'string' || !Object.hasOwn(offers,id) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 || quantities.has(id)) throw invalid();
    quantities.set(id, quantity);
  }
  const items = [...quantities].sort(([a],[b]) => a.localeCompare(b)).map(([id, quantity]) => {
    const { name, price, products, kit } = offers[id];
    return { id, name, quantity, unit_amount_pence: price, line_amount_pence: price * quantity, products: products ?? [], is_kit: kit === true };
  });
  const kitQuantity = items.filter(item => item.is_kit).reduce((sum,item) => sum + item.quantity,0);
  if (kitQuantity > 5) throw invalid();
  if (kitQuantity === 1 && items.every(item => item.is_kit)) throw new ReservationError('use_kit_checkout', 400);

  const subtotal = items.reduce((sum,item) => sum + item.line_amount_pence,0);
  const discount = Math.round(subtotal * discountPercent / 100);
  const postage = subtotal < 5000 ? 430 : 0;
  return { items, kit_quantity: kitQuantity, subtotal_pence: subtotal, discount_pence: discount, postage_pence: postage, amount_pence: subtotal - discount + postage, promo_code: promoCode };
}

export function basketBuyer(value: Record<string, unknown>) {
  const read = (key: string, max = 120) => typeof value[key] === 'string' && value[key].trim().length <= max ? value[key].trim() : '';
  const buyer = {
    email: read('email',254).toLowerCase(),
    first_name: read('first_name'),
    last_name: read('last_name'),
    line1: read('line1'),
    line2: read('line2'),
    city: read('city'),
    county: read('county'),
    postcode: read('postcode',10).toUpperCase(),
    phone: read('phone',40),
    country: 'GB',
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email) ||
      !buyer.first_name || !buyer.line1 || !buyer.city ||
      !/^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})$/.test(buyer.postcode) ||
      ![undefined,'GB'].includes(value.country as string | undefined)) {
    throw new ReservationError('basket_delivery_invalid', 400);
  }
  return buyer;
}

export function basketStripeShipping(buyer: ReturnType<typeof basketBuyer>) {
  return {
    name: [buyer.first_name,buyer.last_name].filter(Boolean).join(' '),
    ...(buyer.phone ? { phone: buyer.phone } : {}),
    address: {
      line1: buyer.line1,
      ...(buyer.line2 ? { line2: buyer.line2 } : {}),
      city: buyer.city,
      ...(buyer.county ? { state: buyer.county } : {}),
      postal_code: buyer.postcode,
      country: buyer.country,
    },
  };
}

export function verifyBasketIntent(pi: any, attempt: any) {
  const mode = basketPaymentMode();
  if (!pi || !attempt || !mode || pi.livemode !== (mode === 'live') || pi.id !== attempt.payment_id ||
      pi.metadata?.checkout_flow !== BASKET_FLOW || pi.metadata?.basket_checkout_id !== attempt.id ||
      pi.currency !== 'gbp' || pi.amount !== attempt.quote.amount_pence) {
    throw new ReservationError('basket_payment_mismatch', 409);
  }
}

export async function settleBasketIntent(db: any, pi: any) {
  const { data: attempt, error } = await db.from('product_basket_checkouts').select('*').eq('id',pi.metadata?.basket_checkout_id ?? '').maybeSingle();
  if (error || !attempt) throw new ReservationError('inventory_unavailable',503);
  verifyBasketIntent(pi,attempt);

  if (pi.status !== 'succeeded' && pi.status !== 'canceled') return attempt;
  if (pi.status === 'succeeded' && pi.amount_received !== attempt.quote.amount_pence) throw new ReservationError('basket_payment_mismatch',409);
  const { data, error: settleError } = await db.rpc('settle_product_basket', {
    p_id: attempt.id, p_payment_id: pi.id, p_outcome: pi.status === 'succeeded' ? 'paid' : 'released',
  });
  if (settleError || !data) throw new ReservationError('inventory_unavailable',503);
  return data;
}
