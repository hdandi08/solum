import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkoutPaymentReference, rememberPaymentResult, resolvePurchaseConfirmation, claimPurchaseEvent } from './purchaseConfirmation.js';
const storage = () => { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }; };
const paid = { id: 'pi_paid', status: 'succeeded', amount: 8500, currency: 'gbp', livemode: true };
afterEach(() => vi.useRealTimers());
describe('purchase confirmation', () => {
  it('uses only the public payment reference for analytics', () => {
    expect(checkoutPaymentReference('pi_paid123_secret_hidden')).toBe('pi_paid123');
    expect(checkoutPaymentReference('hidden_secret_value')).toBeUndefined();
    expect(checkoutPaymentReference(null)).toBeUndefined();
  });
  it('does not confirm an arbitrary success URL', async () => {
    expect(await resolvePurchaseConfirmation({ reference: 'pi_madeup', storage: storage() })).toEqual({ status: 'unverified' });
  });
  it('uses the Stripe result saved by checkout', async () => {
    const store = storage(); rememberPaymentResult(paid, 'ritual', store);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', storage: store })).toMatchObject({ status: 'confirmed', purchase: { eventId: 'pi_paid', value: 85, kitId: 'ritual', livemode: true } });
  });
  it('keeps processing payments pending without a purchase', async () => {
    const store = storage(); rememberPaymentResult({ ...paid, status: 'processing' }, 'ritual', store);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', storage: store })).toEqual({ status: 'processing' });
  });
  it('does not reuse another payment confirmation', async () => {
    const store = storage(); rememberPaymentResult(paid, 'ritual', store);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_other', storage: store })).toEqual({ status: 'unverified' });
  });
  it('checks redirected payments with Stripe', async () => {
    const stripe = { retrievePaymentIntent: vi.fn(async () => ({ paymentIntent: paid })) };
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', clientSecret: 'pi_paid_secret_redirect', kitId: 'ritual', stripe, storage: storage() })).toMatchObject({ status: 'confirmed', purchase: { eventId: 'pi_paid', value: 85 } });
    expect(stripe.retrievePaymentIntent).toHaveBeenCalledWith('pi_paid_secret_redirect');
  });
  it.each(['processing', 'requires_action', 'requires_payment_method', 'canceled'])('never confirms Stripe status %s', async status => {
    const stripe = { retrievePaymentIntent: async () => ({ paymentIntent: { ...paid, status } }) };
    const result = await resolvePurchaseConfirmation({ reference: 'pi_paid', clientSecret: 'pi_paid_secret_redirect', kitId: 'ritual', stripe, storage: storage() });
    expect(result.status).not.toBe('confirmed'); expect(result.purchase).toBeUndefined();
  });
  it('rejects mismatched payment references', async () => {
    const stripe = { retrievePaymentIntent: async () => ({ paymentIntent: { ...paid, id: 'pi_other' } }) };
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', clientSecret: 'pi_paid_secret_redirect', kitId: 'ritual', stripe, storage: storage() })).toEqual({ status: 'unverified' });
  });
  it('fails closed when Stripe cannot be reached', async () => {
    const stripe = { retrievePaymentIntent: async () => { throw new Error('offline'); } };
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', clientSecret: 'pi_paid_secret_redirect', kitId: 'ritual', stripe, storage: storage() })).toEqual({ status: 'unverified' });
  });
  it.each([{ amount: 0 }, { currency: 'usd' }, { amount: NaN }])('rejects invalid purchase values %j', async patch => {
    const store = storage(); rememberPaymentResult({ ...paid, ...patch }, 'ritual', store);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', storage: store })).toEqual({ status: 'unverified' });
  });
  it('expires old browser confirmations', async () => {
    vi.useFakeTimers(); const store = storage(); rememberPaymentResult(paid, 'ritual', store); vi.advanceTimersByTime(25 * 60 * 60 * 1000);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', storage: store })).toEqual({ status: 'unverified' });
  });
  it('confirms inline payments through navigation state when browser storage is blocked', async () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const inlineResult = rememberPaymentResult(paid, 'ritual', blocked);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', inlineResult, storage: blocked })).toMatchObject({ status: 'confirmed', purchase: { eventId: 'pi_paid', value: 85 } });
  });
  it('claims a confirmed purchase once and never claims a pending payment', () => {
    const store = storage(); expect(claimPurchaseEvent({ status: 'processing' }, store)).toBe(false);
    const confirmed = { status: 'confirmed', purchase: { eventId: 'pi_paid', value: 85 } };
    expect(claimPurchaseEvent(confirmed, store)).toBe(true); expect(claimPurchaseEvent(confirmed, store)).toBe(false);
  });
});

describe('multi-kit payment recovery', () => {
  const items = [{ kit_id: 'ground', quantity: 1, unit_amount_pence: 6500, line_amount_pence: 6500 }, { kit_id: 'ritual', quantity: 2, unit_amount_pence: 8500, line_amount_pence: 17000 }];
  it('recovers every paid line and quantity from an inline result', async () => {
    const store = storage();
    const inlineResult = rememberPaymentResult({ ...paid, amount: 23500 }, 'ritual', store, items);
    expect(await resolvePurchaseConfirmation({ reference: 'pi_paid', inlineResult, storage: store })).toMatchObject({ status: 'confirmed', purchase: { items, totalQuantity: 3, value: 235, kitId: null } });
  });
  it('restores redirect quantities only when their sum matches the verified Stripe amount', async () => {
    const { rememberPaymentOrder } = await import('./purchaseConfirmation.js');
    const store = storage(); rememberPaymentOrder('pi_paid_secret_test', items, store);
    const input = { reference: 'pi_paid', clientSecret: 'pi_paid_secret_test', kitId: 'ritual', storage: store };
    expect(await resolvePurchaseConfirmation({ ...input, stripe: { retrievePaymentIntent: async () => ({ paymentIntent: { ...paid, amount: 23500 } }) } })).toMatchObject({ status: 'confirmed', purchase: { items, totalQuantity: 3, value: 235 } });
    expect(await resolvePurchaseConfirmation({ ...input, stripe: { retrievePaymentIntent: async () => ({ paymentIntent: paid }) } })).toEqual({ status: 'unverified' });
  });
});

it('preserves a discounted snapshot through redirect and refresh after campaign expiry', async()=>{
 const {rememberPaymentOrder}=await import('./purchaseConfirmation.js');
 const store=storage();
 const order={items:[{kit_id:'ground',quantity:1,unit_amount_pence:5850,line_amount_pence:5850},{kit_id:'ritual',quantity:2,unit_amount_pence:7650,line_amount_pence:15300}],totalQuantity:3,amountPence:21150,subtotalPence:23500,discountPence:2350,promo:{code:'PERSONAL',discount_percent:10}};
 rememberPaymentOrder('pi_paid_secret_test',order,store);
 const result=await resolvePurchaseConfirmation({reference:'pi_paid',clientSecret:'pi_paid_secret_test',kitId:'ritual',storage:store,stripe:{retrievePaymentIntent:async()=>({paymentIntent:{...paid,amount:21150}})}});
 expect(result).toMatchObject({status:'confirmed',purchase:{value:211.5,subtotalPence:23500,discountPence:2350,promo:order.promo,items:order.items}});
 expect(await resolvePurchaseConfirmation({reference:'pi_paid',storage:store})).toEqual(result);
});
