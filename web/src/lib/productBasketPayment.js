const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
const attemptKey = 'solum.product-basket-payment.v1';

const messages = {
  basket_stock_unavailable: 'Some items are no longer available in those quantities. Please edit your basket.',
  basket_delivery_invalid: 'Enter your email and full UK delivery address.',
  basket_checkout_unavailable: 'Basket payments are temporarily unavailable. Please try again.',
  promo_unavailable: 'This discount code could not be applied. Check the code before paying.',
  payment_processing: 'Your previous payment is still processing. Check its status before trying again.',
  reservation_expired: 'Your stock hold has ended. Please try again.',
};

export async function basketPaymentRequest(body) {
  const response = await fetch(`${url}/functions/v1/create-basket-payment-intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${anon}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = Error(messages[result.error] ?? 'We could not check your basket payment. Please try again.');
    error.code = result.error;
    throw error;
  }
  return result;
}

export function verifyBasketQuote(order, quote) {
  const matches = Array.isArray(quote?.items) && quote.items.length === order.items.length
    && quote.items.every(item => order.items.some(local => local.id === item.id
      && local.quantity === item.quantity && local.unitAmountPence === item.unit_amount_pence));
  if (!matches || quote.amount_pence !== order.totalPence || quote.postage_pence !== order.deliveryPence
    || quote.subtotal_pence !== order.subtotalPence || quote.discount_pence !== order.discountPence) {
    throw Object.assign(Error('Your basket price changed. Review your basket and try again.'), { code: 'basket_price_changed' });
  }
}

export function readBasketAttempt() {
  try { return JSON.parse(sessionStorage.getItem(attemptKey)); } catch { return null; }
}

export function saveBasketAttempt(attempt) {
  try {
    if (attempt) sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
    else sessionStorage.removeItem(attemptKey);
  } catch { /* The active payment remains in memory if storage is disabled. */ }
}

export async function basketAttemptFingerprint(body) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
