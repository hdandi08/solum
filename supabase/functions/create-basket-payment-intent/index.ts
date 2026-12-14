import Stripe from 'https://esm.sh/stripe@14?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno';
import { BASKET_FLOW, basketBuyer, basketPaymentMode, basketPaymentsEnabled, basketStripeShipping, quoteProductBasket, settleBasketIntent, verifyBasketIntent } from '../_shared/productBasket.ts';
import { isSharedOfferCode, readSharedOffer } from '../_shared/metaPromo.ts';
import { ReservationError } from '../_shared/checkoutReservation.ts';
import { boundedTrackingId, dynamicPaymentMethodOptions } from '../_shared/paymentMethods.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2024-06-20' });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const json = (value: unknown, status = 200) => Response.json(value,{headers,status});

function summary(a: any) {
  return { state:a.state, quote:a.quote, order_id:a.order_id, expires_at:a.expires_at, ...(a.state === 'paid' ? { payment_reference:a.payment_id } : {}) };
}

async function readAttempt(id: string) {
  const {data,error}=await db.from('product_basket_checkouts').select('*').eq('id',id).maybeSingle();
  if (error) throw new ReservationError('inventory_unavailable',503);
  return data;
}

async function paymentStatus(attempt: any) {
  if (attempt.state !== 'held' || !attempt.payment_id) return attempt;
  const pi=await stripe.paymentIntents.retrieve(attempt.payment_id);
  return await settleBasketIntent(db,pi);
}

Deno.serve(async req => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (req.method!=='POST') return json({error:'method_not_allowed'},405);
  const mode = basketPaymentMode();
  if (!mode) return json({error:'basket_checkout_unavailable'},503);

  try {
    const body=await req.json().catch(()=>null);
    if (!body || !uuid.test(body.request_id ?? '')) throw new ReservationError('invalid_basket',400);
    const id=body.request_id;
    if (body.action==='status' || body.action==='release') {
      const a=await readAttempt(id);
      if (!a) return json({error:'basket_not_found'},404);
      if (body.action==='status') return json(summary(await paymentStatus(a)));
      if(a.state!=='held') return json(summary(a));
      if(!a.payment_id) {
        const {data,error}=await db.rpc('settle_product_basket',{p_id:id,p_payment_id:null,p_outcome:'released'});
        if(error || !data) throw new ReservationError('inventory_unavailable',503);
        return json(summary(data));
      }

      let pi=await stripe.paymentIntents.retrieve(a.payment_id);
      verifyBasketIntent(pi,a);
      if (pi.status==='succeeded') return json(summary(await settleBasketIntent(db,pi)));
      if (pi.status==='processing' || pi.status==='requires_capture') throw new ReservationError('payment_processing',409);
      if (pi.status!=='canceled') pi=await stripe.paymentIntents.cancel(pi.id,{}, {idempotencyKey:`release-basket/${id}`});
      return json(summary(await settleBasketIntent(db,pi)));
    }

    if (!basketPaymentsEnabled()) return json({error:'basket_checkout_unavailable'},503);
    if (body.action!=='start' || !body.buyer || typeof body.buyer!=='object') throw new ReservationError('invalid_basket',400);
    const buyer=basketBuyer(body.buyer);
    let offer=null;
    if (body.promo_code != null) {
      if (isSharedOfferCode(body.promo_code)) offer=await readSharedOffer(db,body.promo_code);
      if(!offer) throw new ReservationError('promo_unavailable',409);
    }
    const quote=quoteProductBasket(body.items,offer?.discount_percent ?? 0,offer?.code ?? null);
    const {data:a,error}=await db.rpc('reserve_product_basket',{p_id:id,p_quote:quote,p_buyer:buyer});
    if(error || !a) {
      if (error?.message==='basket_stock_unavailable' || error?.message==='basket_changed') throw new ReservationError(error.message,409);
      throw new ReservationError('inventory_unavailable',503);
    }
    if(a.state==='paid' || a.state==='refunded') return json(summary(a));
    if(a.state!=='held' || Date.parse(a.expires_at)<=Date.now()) throw new ReservationError('reservation_expired',409);

    let pi = a.payment_id ? await stripe.paymentIntents.retrieve(a.payment_id) : await stripe.paymentIntents.create({
      amount:quote.amount_pence,currency:'gbp',
      ...dynamicPaymentMethodOptions(),
      shipping:basketStripeShipping(buyer),
      description: mode === 'test' ? 'SOLUM basket — development test order' : 'SOLUM online order',
      metadata:{
        checkout_flow:BASKET_FLOW, basket_checkout_id:id,
        fbp:boundedTrackingId(body.fbp), fbc:boundedTrackingId(body.fbc),
        ttclid:boundedTrackingId(body.ttclid), ttp:boundedTrackingId(body.ttp),
        analytics_id:typeof body.analytics_id === 'string' && uuid.test(body.analytics_id) ? body.analytics_id : '',
      },
    },{idempotencyKey:`product-basket/${id}`});
    if(!a.payment_id) {
      const {data:bound,error:bindError}=await db.from('product_basket_checkouts').update({payment_id:pi.id})
        .eq('id',id).eq('state','held').gt('expires_at',new Date().toISOString()).or(`payment_id.is.null,payment_id.eq.${pi.id}`).select().maybeSingle();
      if(bindError || !bound) {
        // The secret was never returned. The reservation worker handles uncertain releases.
        throw new ReservationError('inventory_unavailable',503);
      }
      a.payment_id=pi.id;
      pi=await stripe.paymentIntents.retrieve(pi.id);
    }
    verifyBasketIntent(pi,a);
    if(pi.status==='succeeded' || pi.status==='canceled') return json(summary(await settleBasketIntent(db,pi)));
    if(pi.status==='processing' || pi.status==='requires_capture') throw new ReservationError('payment_processing',409);
    return json({...summary(a),client_secret:pi.client_secret,livemode:pi.livemode});
  } catch (cause) {
    if (cause instanceof ReservationError) return json({error:cause.code},cause.status);
    console.error('product_basket_provider_failure',cause instanceof Error ? cause.name : 'unknown');
    return json({error:'basket_checkout_unavailable'},503);
  }
});
