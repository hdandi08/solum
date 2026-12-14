import {normalizeKitItems} from './kitOrder.js';
import { buildFirstBoxPaymentIntentBody } from './firstBoxPaymentIntent.js';

export const RESTORED_EXPRESS_WALLETS = Object.freeze({
  applePay: 'always',
  googlePay: 'always',
  link: 'auto',
  paypal: 'auto',
  amazonPay: 'never',
  klarna: 'never',
});

export const EXPRESS_CHECKOUT_EVENTS = Object.freeze({
  loading: 'express_loading',
  slow: 'express_slow',
  availability: 'express_availability',
  clicked: 'express_clicked',
  cancelled: 'express_cancelled',
  error: 'express_error',
  initiated: 'checkout_initiated',
});

export function startExpressLoadTracking({ capture, kit, source, now = () => performance.now() }) {
  const started = now();
  const context = { kit, source };
  capture(EXPRESS_CHECKOUT_EVENTS.loading, context);
  const timer = setTimeout(() => {
    capture(EXPRESS_CHECKOUT_EVENTS.slow, { ...context, load_ms: Math.round(now() - started) });
  }, 4000);
  return {
    finish() {
      clearTimeout(timer);
      return { load_ms: Math.round(now() - started), page_elapsed_ms: Math.round(now()) };
    },
    stop() { clearTimeout(timer); },
  };
}

export function expressCheckoutElementOptions() {
  return {
    buttonHeight: 48,
    layout: { maxColumns: 2, maxRows: 2, overflow: 'auto' },
    paymentMethodOrder: ['apple_pay', 'google_pay', 'paypal', 'link'],
    emailRequired: true,
    shippingAddressRequired: true,
    phoneNumberRequired: false,
    allowedShippingCountries: ['GB'],
    shippingRates: [{
      id: 'delivery-included',
      displayName: 'UK delivery included',
      amount: 0,
    }],
    paymentMethods: { ...RESTORED_EXPRESS_WALLETS },
  };
}

export function expressWalletAvailability(methods = {}) {
  // ready uses booleans; availablepaymentmethodschange uses { available }.
  const available = value => value === true || value?.available === true;
  return {
    available: Object.values(methods ?? {}).some(available),
    apple_pay: available(methods?.applePay),
    google_pay: available(methods?.googlePay),
    link: available(methods?.link),
    paypal: available(methods?.paypal),
  };
}

export function notifyExpressPaymentFailed(event, message) {
  const publicMessage = String(message ?? '').trim().slice(0, 200);
  event?.paymentFailed?.({
    reason: 'fail',
    ...(publicMessage ? { message: publicMessage } : {}),
  });
}

export function expressElementsOptions({ amountPence, appearance }) {
  return {
    mode: 'payment',
    amount: amountPence,
    currency: 'gbp',
    appearance,
  };
}

function walletForm(event) {
  const shipping = event.shippingAddress ?? {};
  const billing = event.billingDetails ?? {};
  const address = shipping.address ?? {};
  const fullName = String(shipping.name || billing.name || '').trim();
  const [firstName = '', ...lastNameParts] = fullName.split(/\s+/).filter(Boolean);

  return {
    form: {
      email: String(billing.email ?? '').trim().toLowerCase(),
      first_name: firstName || fullName || 'Customer',
      last_name: lastNameParts.join(' '),
      phone: String(billing.phone ?? '').trim(),
      line1: String(address.line1 ?? '').trim(),
      line2: String(address.line2 ?? '').trim(),
      city: String(address.city ?? '').trim(),
      county: String(address.state ?? '').trim(),
      postcode: String(address.postal_code ?? '').trim(),
    },
    firstName: firstName || fullName || 'Customer',
  };
}

export async function buildExpressPaymentIntentBody({
  event,
  kitId,
  items,
  promo,
  source,
  siteHost,
  tikTokIds = {},
  metaIds = {},
  attribution = {},
}, tokenResolver) {
  const { form, firstName } = walletForm(event);
  const body = await buildFirstBoxPaymentIntentBody({
    kitId,
    items,
    promo,
    form,
    source,
    siteHost,
    tikTokIds,
    metaIds,
    attribution,
  }, tokenResolver);

  return {
    buyer: { email: form.email, firstName },
    body: {
      ...body,
      // The wallet supplies shipping during client-side confirmation. Mark this
      // so the server doesn't lock the PaymentIntent shipping field first.
      payment_flow: 'express_wallet',
    },
  };
}

// A previously issued wallet quote may finish after the campaign ends. Reuse
// only the exact buyer, delivery and kit snapshot; this never creates a quote.
export function reusablePromoWalletAttempt(attempt, {event,kitId,items,promo}) {
  const body=attempt?.checkout_body;
  if(!attempt?.promo || !body || (promo && promo.code!==attempt.promo.code)) return false;
  const {form}=walletForm(event);
  if(form.email!==body.email) throw Error(`Use ${body.email} for your personal offer. Your wallet email must match too.`);
  const sameDetails=['email','first_name','last_name','phone','line1','line2','city','county','postcode'].every(key=>String(form[key]??'').trim()===String(body[key]??'').trim());
  return sameDetails && JSON.stringify(normalizeKitItems(items??[{kit_id:kitId,quantity:1}]))===JSON.stringify(normalizeKitItems(body.items));
}
