import { BASKET_FLOW, basketPaymentMode, settleBasketIntent } from '../_shared/productBasket.ts';
import { verifyPromoPaidEmail, promoEmailFinancials } from '../_shared/metaPromo.ts';
import { multiKitEnvironmentAllowed, multiKitPaymentModeAllowed, verifyMultiKitPayment, verifiedMultiKitShipping, multiKitSummary, multiKitEmailLines, type KitItem } from '../_shared/multiKitOrder.ts';
import {ensureCheckoutSubscription} from '../_shared/checkoutSubscription.ts';
import Stripe from 'https://esm.sh/stripe@14?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno';
import { sendPosthogPurchase } from '../_shared/posthog.ts';
import { calculateAwinCommissionableAmount, classifyThenEnqueueAwinConversion, paymentIntentCreatedAt } from '../_shared/awinCommission.ts';
import {
  deliverOrderEmailNotifications,
  requireAcceptedResendResponse,
  type OrderEmailDeliveryState,
} from '../_shared/orderEmailDelivery.ts';
import {
  classifyAwinEligibility,
  paymentIntentPurchaseSideEffectsAttempted,
  resolveOrderEmailDeliveryPolicy,
  shouldSendExternalPurchaseSideEffects,
  validatedIntegerMetadata,
  validatedVoucher,
  verifyStripeWebhookWithDevelopmentFallback,
  withPaymentIntentPurchaseSideEffectsAttempted,
} from '../_shared/purchaseSafety.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2024-06-20' });

const KIT_NAMES: Record<string, string> = {
  ground: 'GROUND', ritual: 'RITUAL', sovereign: 'SOVEREIGN',
};

// Deduct inventory for a kit order. order_type: 'first_box' | 'refill'
async function deductInventory(
  db: ReturnType<typeof createClient<any>>,
  kit_id: string,
  order_type: 'first_box' | 'refill',
  reference_id: string,
) {
  try {
    const qtyField = order_type === 'first_box' ? 'first_box_qty' : 'refill_qty';

    const { data: kitProducts } = await db
      .from('kit_products')
      .select(`product_id, ${qtyField}`)
      .eq('kit_id', kit_id)
      .gt(qtyField, 0);

    if (!kitProducts?.length) return;

    for (const kp of kitProducts) {
      const qty = (kp as { first_box_qty?: number; refill_qty?: number })[qtyField] as number;

      // Decrement stock (floor at 0 — never go negative)
      const { data: product } = await db
        .from('products')
        .select('current_stock')
        .eq('id', kp.product_id)
        .single();

      const newStock = Math.max(0, (product?.current_stock ?? 0) - qty);

      await db.from('products')
        .update({ current_stock: newStock })
        .eq('id', kp.product_id);

      await db.from('inventory_transactions').insert({
        product_id: kp.product_id,
        transaction_type: 'outbound_order',
        quantity: -qty,
        reference_type: 'order',
        reference_id,
        notes: `${order_type === 'first_box' ? 'First box' : 'Refill'} — ${KIT_NAMES[kit_id] ?? kit_id} kit`,
        created_by: 'system',
      });
    }
  } catch (err) {
    // Never let inventory errors block order processing
    console.error('inventory_deduction_error', err);
  }
}

// Inventory state and order flags commit in the same database transaction.
async function deductKitInventory(db: ReturnType<typeof createClient<any>>, orderId: string, _kitId: string, resourceId?: string) {
  const { error } = await db.rpc('finalise_checkout_inventory', {p_order_id:orderId,p_resource_id:resourceId ?? null});
  if(error) throw new Error(`kit_inventory_finalisation_failed: ${error.message}`);
}
async function restockKitInventory(db: ReturnType<typeof createClient<any>>, orderId: string, _kitId: string) {
  const { error } = await db.rpc('restock_checkout_inventory', {p_order_id:orderId});
  if(error) throw new Error(`kit_inventory_restock_failed: ${error.message}`);
}

function escapeEmailText(value: unknown) { return String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!)); }
type BasketEmailItem = { id:string; name:string; quantity:number; line_amount_pence:number; unit_amount_pence:number; is_kit:boolean };
type BasketEmail = { items:BasketEmailItem[]; address:Record<string,any>; amount_pence:number; discount_pence:number; postage_pence:number; kit_quantity:number };
type MultiKitEmail = { items: KitItem[]; address: Record<string, any>; promo?:{subtotal_pence:number;discount_pence:number} };

function basketEmailLines(basket: BasketEmail) {
  const summary = basket.items.map(item => `${escapeEmailText(item.name)} × ${item.quantity} · £${(item.line_amount_pence / 100).toFixed(2)}`).join('<br>');
  const postage = basket.postage_pence ? `£${(basket.postage_pence / 100).toFixed(2)}` : 'Free';
  const discount = basket.discount_pence ? `<br>Discount: −£${(basket.discount_pence / 100).toFixed(2)}` : '';
  const delivery = Object.values(basket.address).length
    ? '<br><br>'+['name','line1','line2','city','postcode','country'].map(key=>basket.address[key]).filter(Boolean).map(escapeEmailText).join('<br>')
    : '';
  const boxes = basket.kit_quantity
    ? '<br>Each boxed kit ships separately.' : '';
  const loose = basket.items.some(item=>!item.is_kit)
    ? '<br>Loose products ship together in one parcel.' : '';
  return `${summary}${discount}<br>UK delivery: ${postage}<br><strong>Total: £${(basket.amount_pence / 100).toFixed(2)}</strong>${boxes}${loose}${delivery}`;
}

async function sendConfirmationEmail(
  email: string,
  firstName: string,
  kitId: string,
  orderRef: string,
  isOneTime = false,
  dispatchDate?: string,
  arrivalDate?: string,
  subjectPrefix = '',
  idempotencyKey?: string,
  multiKit?: MultiKitEmail,
  basket?: BasketEmail,
) {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) throw new Error('resend_email_not_configured:customer_confirmation');

  const kitName = basket ? 'Your SOLUM order' : multiKit ? multiKitSummary(multiKit.items) : KIT_NAMES[kitId] ?? kitId.toUpperCase();

  const step3 = isOneTime
    ? `<tr><td bgcolor="#181C24" style="background-color:#181C24;padding:20px 24px;border-bottom:1px solid #1e2530;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="32" style="font-size:22px;font-weight:700;color:#2E6DA4;vertical-align:top;padding-top:2px;">3</td>
                <td><p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#F0ECE2;">We'll check in at two weeks</p><p style="margin:0;font-size:13px;color:rgba(240,236,226,0.45);line-height:1.55;">Once you've had time to use the kit properly, we'll ask a few quick questions. Your feedback directly shapes what we build next.</p></td>
              </tr></table>
            </td></tr>`
    : `<tr><td bgcolor="#181C24" style="background-color:#181C24;padding:20px 24px;border-bottom:1px solid #1e2530;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="32" style="font-size:22px;font-weight:700;color:#2E6DA4;vertical-align:top;padding-top:2px;">3</td>
                <td><p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#F0ECE2;">Refills every 30 days</p><p style="margin:0;font-size:13px;color:rgba(240,236,226,0.45);line-height:1.55;">Your first refill is charged 30 days from today — you saw the exact date at checkout. Every 30 days after that. You'll never run out.</p></td>
              </tr></table>
            </td></tr>`;

  const footerLine = isOneTime
    ? ``
    : `<p style="margin:4px 0 0;font-size:11px;color:rgba(240,236,226,0.2);">You can cancel any time from your account.</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body,#bgwrap{background-color:#08090B !important;}</style>
</head>
<body bgcolor="#08090B" style="margin:0;padding:0;background-color:#08090B;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table id="bgwrap" width="100%" cellpadding="0" cellspacing="0" bgcolor="#08090B" style="background-color:#08090B;border-collapse:collapse;">
    <tr><td align="center" bgcolor="#08090B" style="background-color:#08090B;padding:0;">
      <table width="600" cellpadding="0" cellspacing="0" bgcolor="#08090B" style="max-width:600px;width:100%;background-color:#08090B;border-collapse:collapse;">

        <!-- Header -->
        <tr><td bgcolor="#08090B" style="background-color:#08090B;padding:32px 48px 26px;border-bottom:1px solid #181c24;">
          <img src="https://bysolum.co.uk/email/solum-logo.png" alt="SOLUM" width="140" height="26" style="display:block;border:0;" />
          <p style="margin:10px 0 0;margin-left:4px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#4A8FC7;font-weight:600;">Your body. Done right.</p>
        </td></tr>

        <!-- Hero -->
        <tr><td bgcolor="#08090B" style="background-color:#08090B;padding:48px 48px 36px;">
          <p style="margin:0 0 8px;font-size:9px;letter-spacing:4px;text-transform:uppercase;color:#4A8FC7;font-weight:700;">Order Confirmed</p>
          <h1 style="margin:0 0 20px;font-size:44px;font-weight:700;letter-spacing:0.04em;color:#F0ECE2;text-transform:uppercase;line-height:0.95;">Ritual Begins,<br>${firstName}.</h1>
          <div style="width:48px;height:1px;background:#2E6DA4;margin-bottom:20px;"></div>
          <p style="margin:0;font-size:15px;color:rgba(240,236,226,0.65);line-height:1.7;">${multiKit ? 'Your kits are confirmed.' : `Your ${kitName} Kit is confirmed.`} Here's everything you need to know.</p>
        </td></tr>

        <!-- Order ref -->
        <tr><td bgcolor="#08090B" style="background-color:#08090B;padding:0 48px 36px;">
          <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#181C24" style="background-color:#181C24;border:1px solid #1e2530;">
            <tr><td bgcolor="#181C24" style="background-color:#181C24;padding:22px 28px;">
              <p style="margin:0 0 6px;font-size:9px;letter-spacing:4px;text-transform:uppercase;color:rgba(240,236,226,0.35);font-weight:600;">Order Reference</p>
              <p style="margin:0 0 4px;font-size:30px;font-weight:700;letter-spacing:0.1em;color:#F0ECE2;">#${orderRef}</p>
              <p style="margin:0;font-size:11px;color:rgba(240,236,226,0.3);letter-spacing:1px;">Keep this for your records</p>
            </td></tr>
          </table>
        </td></tr>

        ${basket ? `<tr><td style="padding:0 48px 36px;color:#F0ECE2;font-size:15px;line-height:1.8;">${basketEmailLines(basket)}</td></tr>` : multiKit ? `<tr><td style="padding:0 48px 36px;color:#F0ECE2;font-size:15px;line-height:1.8;">${multiKitEmailLines(multiKit.items)}<br>${promoEmailFinancials(multiKit.promo)}<strong>Total: £${(multiKit.items.reduce((sum,item)=>sum+item.line_amount_pence,0)/100).toFixed(2)}</strong><br>Free UK delivery. Your ${multiKit.items.reduce((sum,item)=>sum+item.quantity,0)} kits will be sent in separate parcels.<br><br>${['name','line1','line2','city','postcode','country'].map(key=>multiKit.address[key]).filter(Boolean).map(escapeEmailText).join('<br>')}</td></tr>` : ''}
        <!-- What happens next -->
        <tr><td bgcolor="#08090B" style="background-color:#08090B;padding:0 48px 48px;">
          <p style="margin:0 0 20px;font-size:9px;letter-spacing:4px;text-transform:uppercase;color:#4A8FC7;font-weight:700;">What Happens Next</p>
          <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#08090B" style="background-color:#08090B;border-collapse:collapse;border:1px solid #1e2530;">
            <tr><td bgcolor="#181C24" style="background-color:#181C24;padding:20px 24px;border-bottom:1px solid #1e2530;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="32" style="font-size:22px;font-weight:700;color:#2E6DA4;vertical-align:top;padding-top:2px;">1</td>
                <td><p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#F0ECE2;">Confirmation email</p><p style="margin:0;font-size:13px;color:rgba(240,236,226,0.45);line-height:1.55;">That's this one. You're all set.</p></td>
              </tr></table>
            </td></tr>
            <tr><td bgcolor="#181C24" style="background-color:#181C24;padding:20px 24px;border-bottom:1px solid #1e2530;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="32" style="font-size:22px;font-weight:700;color:#2E6DA4;vertical-align:top;padding-top:2px;">2</td>
                <td><p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#F0ECE2;">${dispatchDate ? `Ships ${dispatchDate}` : 'Kit ships within 2 days'}</p><p style="margin:0;font-size:13px;color:rgba(240,236,226,0.45);line-height:1.55;">${multiKit ? 'Your complete order — each kit in a separate parcel.' : `Your full ${kitName} Kit — tools and consumables.`}${arrivalDate ? ` Est. delivery ${arrivalDate}.` : ''} You'll get a tracking email when it's on its way.</p></td>
              </tr></table>
            </td></tr>
            ${step3}
            <tr><td bgcolor="#181C24" style="background-color:#181C24;padding:20px 24px;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="32" style="font-size:22px;font-weight:700;color:#2E6DA4;vertical-align:top;padding-top:2px;">4</td>
                <td><p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#F0ECE2;">Your ritual guide</p><p style="margin:0;font-size:13px;color:rgba(240,236,226,0.45);line-height:1.55;">Full step-by-step for your daily and weekly ritual. Scan the QR code on the box or go to <a href="https://bysolum.co.uk/ritual" style="color:#4A8FC7;text-decoration:none;">bysolum.co.uk/ritual</a></p></td>
              </tr></table>
            </td></tr>
          </table>
        </td></tr>

        <!-- Footer -->
        <tr><td bgcolor="#08090B" style="background-color:#08090B;border-top:1px solid #1e2530;padding:28px 48px 36px;">
          <p style="margin:0 0 6px;font-size:12px;color:rgba(240,236,226,0.35);line-height:1.7;">Questions? Email us at <a href="mailto:contact@bysolum.com" style="color:#4A8FC7;text-decoration:none;">contact@bysolum.com</a></p>
          <p style="margin:0;font-size:11px;color:rgba(240,236,226,0.2);letter-spacing:1px;">SOLUM &nbsp;·&nbsp; bysolum.co.uk &nbsp;·&nbsp; Your body. Done right.</p>
          ${footerLine}
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: 'SOLUM <no-reply@orders.bysolum.co.uk>',
      to: email,
      subject: `${subjectPrefix}Order confirmed. Your ${kitName} Kit is on its way.`,
      html,
    }),
  });
  return await requireAcceptedResendResponse(response, 'customer_confirmation');
}

async function sendAdminNotification(
  firstName: string,
  orderRef: string,
  kitId: string,
  amountPence: number,
  subjectPrefix = '',
  idempotencyKey?: string,
  multiKit?: MultiKitEmail,
  basket?: BasketEmail,
) {
  console.log('admin_notification_start', { orderRef, firstName });
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) throw new Error('resend_email_not_configured:admin_notification');

  const kitName = basket ? 'Your SOLUM order' : multiKit ? multiKitSummary(multiKit.items) : KIT_NAMES[kitId] ?? kitId.toUpperCase();
  const amount = `£${(amountPence / 100).toFixed(2)}`;
  const now = new Date();
  const dateTime = `${now.toISOString().slice(0, 10)} ${now.toISOString().slice(11, 16)} UTC`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: 'SOLUM Orders <no-reply@orders.bysolum.co.uk>',
      to: 'harsha@bysolum.com',
      subject: `${subjectPrefix}New order — ${firstName} · ${kitName} · #${orderRef}`,
      html: `<!DOCTYPE html><html lang="en"><body bgcolor="#08090B" style="margin:0;padding:32px;background-color:#08090B;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
<p style="margin:0 0 24px;font-size:20px;font-weight:700;color:#F0ECE2;letter-spacing:0.05em;">NEW ORDER</p>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:400px;">
  <tr><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:rgba(240,236,226,0.4);font-size:11px;letter-spacing:2px;text-transform:uppercase;width:120px;">Order</td><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:#F0ECE2;font-size:16px;font-weight:700;letter-spacing:0.08em;">#${orderRef}</td></tr>
  <tr><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:rgba(240,236,226,0.4);font-size:11px;letter-spacing:2px;text-transform:uppercase;">Name</td><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:#F0ECE2;font-size:14px;">${firstName}</td></tr>
  <tr><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:rgba(240,236,226,0.4);font-size:11px;letter-spacing:2px;text-transform:uppercase;">Kit</td><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:#F0ECE2;font-size:14px;">${basket ? basketEmailLines(basket) : multiKit ? multiKitEmailLines(multiKit.items)+'<br>'+promoEmailFinancials(multiKit.promo) : kitName}</td></tr>
  <tr><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:rgba(240,236,226,0.4);font-size:11px;letter-spacing:2px;text-transform:uppercase;">Amount</td><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;border-bottom:1px solid #1e2530;color:#4A8FC7;font-size:14px;font-weight:700;">${amount}</td></tr>
  <tr><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;color:rgba(240,236,226,0.4);font-size:11px;letter-spacing:2px;text-transform:uppercase;">Date</td><td bgcolor="#181C24" style="padding:12px 20px;background-color:#181C24;color:rgba(240,236,226,0.6);font-size:13px;">${dateTime}</td></tr>
</table>
</body></html>`,
    }),
  });
  const result = await requireAcceptedResendResponse(response, 'admin_notification');
  console.log('admin_notification_sent', { orderRef, resendId: result.resendId });
  return result;
}

type StoredOrderEmailDeliveryState = OrderEmailDeliveryState & { id: string };

async function deliverPaidOrderEmails(
  db: ReturnType<typeof createClient<any>>,
  input: {
    orderId: string;
    livemode: boolean | undefined;
    customerEmail?: string | null;
    firstName: string;
    kitId: string;
    orderRef: string;
    amountPence: number;
    isOneTime: boolean;
    dispatchDate?: string;
    arrivalDate?: string;
    multiKit?: MultiKitEmail;
    basket?: BasketEmail;
  },
) {
  const policy = resolveOrderEmailDeliveryPolicy(
    input.livemode,
    Deno.env.get('SUPABASE_URL'),
  );
  if (!policy.send) return;

  const { data: storedOrder, error: storedOrderError } = await db
    .from('orders')
    .select('id, status, customer_confirmation_email_sent_at, admin_notification_email_sent_at')
    .eq('id', input.orderId)
    .single();
  if (storedOrderError || !storedOrder) {
    throw new Error(`order_email_delivery_state_read_failed: ${storedOrderError?.message ?? 'missing order'}`);
  }

  if(storedOrder.status === 'refunded') return;

  const state = {
    id: storedOrder.id,
    customerConfirmationSentAt: storedOrder.customer_confirmation_email_sent_at,
    adminNotificationSentAt: storedOrder.admin_notification_email_sent_at,
  } as StoredOrderEmailDeliveryState;

  await deliverOrderEmailNotifications({
    customerEmail: input.customerEmail,
    state,
    sendCustomerConfirmation: () => sendConfirmationEmail(
      input.customerEmail?.trim().toLowerCase() ?? '',
      input.firstName,
      input.kitId,
      input.orderRef,
      input.isOneTime,
      input.dispatchDate,
      input.arrivalDate,
      policy.subjectPrefix,
      `order-confirmation/${input.orderId}`,
      input.multiKit,
      input.basket,
    ),
    markCustomerConfirmationSent: async (resendId) => {
      const sentAt = new Date().toISOString();
      const { data, error } = await db.from('orders')
        .update({
          customer_confirmation_email_sent_at: sentAt,
          customer_confirmation_email_resend_id: resendId,
        })
        .eq('id', input.orderId)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        throw new Error(`customer_confirmation_email_record_failed: ${error?.message ?? 'missing order'}`);
      }
      state.customerConfirmationSentAt = sentAt;
    },
    sendAdminNotification: () => sendAdminNotification(
      input.firstName,
      input.orderRef,
      input.kitId,
      input.amountPence,
      policy.subjectPrefix,
      `founder-order-notification/${input.orderId}`,
      input.multiKit,
      input.basket,
    ),
    markAdminNotificationSent: async (resendId) => {
      const sentAt = new Date().toISOString();
      const { data, error } = await db.from('orders')
        .update({
          admin_notification_email_sent_at: sentAt,
          admin_notification_email_resend_id: resendId,
        })
        .eq('id', input.orderId)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        throw new Error(`admin_notification_email_record_failed: ${error?.message ?? 'missing order'}`);
      }
      state.adminNotificationSentAt = sentAt;
    },
  });
}

async function logEvent(
  supabase: ReturnType<typeof createClient<any>>,
  stripe_event_id: string,
  event_type: string,
  customer_id: string | null,
  data: Record<string, unknown>
) {
  await supabase.from('events').insert({ stripe_event_id, event_type, customer_id, data });
}

const PAYMENT_INTENT_CLAIM_STALE_MS = 10 * 60 * 1000;

type PaymentIntentClaim = {
  key: string;
  token: string;
  data: Record<string, unknown>;
};

type PaymentIntentClaimResult =
  | { state: 'claimed'; claim: PaymentIntentClaim }
  | { state: 'completed' }
  | { state: 'processing' };

function paymentIntentClaimData(
  paymentIntentId: string,
  stripeEventId: string,
  token: string,
  purchaseSideEffectsAttempted: boolean | undefined,
  revision = 1,
) {
  return {
    state: 'processing',
    payment_intent_id: paymentIntentId,
    stripe_event_id: stripeEventId,
    claim_token: token,
    claimed_at: new Date().toISOString(),
    ...(purchaseSideEffectsAttempted === undefined
      ? {}
      : { purchase_side_effects_attempted: purchaseSideEffectsAttempted }),
    revision,
  };
}

function paymentIntentClaimRevision(data: Record<string, unknown>) {
  return typeof data.revision === 'number' && Number.isSafeInteger(data.revision) && data.revision >= 1
    ? data.revision
    : undefined;
}

function paymentIntentClaimIsStale(data: Record<string, unknown>) {
  const claimedAt = typeof data.claimed_at === 'string' ? Date.parse(data.claimed_at) : NaN;
  return Number.isFinite(claimedAt) && Date.now() - claimedAt >= PAYMENT_INTENT_CLAIM_STALE_MS;
}

async function claimPaymentIntent(
  supabase: ReturnType<typeof createClient<any>>,
  event: Stripe.Event,
  pi: Stripe.PaymentIntent,
): Promise<PaymentIntentClaimResult> {
  const key = `payment_intent.succeeded:${pi.id}`;
  const token = crypto.randomUUID();
  const data = paymentIntentClaimData(pi.id, event.id, token, false);
  const { error: insertError } = await supabase.from('events').insert({
    stripe_event_id: key,
    event_type: event.type,
    customer_id: null,
    data,
  });
  if (!insertError) return { state: 'claimed', claim: { key, token, data } };
  if (insertError.code !== '23505') throw new Error(`payment_intent_claim_failed: ${insertError.message}`);

  const { data: existingClaim, error: readError } = await supabase
    .from('events')
    .select('data')
    .eq('stripe_event_id', key)
    .maybeSingle();
  if (readError || !existingClaim) throw new Error(`payment_intent_claim_read_failed: ${readError?.message ?? 'missing claim'}`);

  const existingData = existingClaim.data as Record<string, unknown>;
  if (existingData.state === 'completed') return { state: 'completed' };
  if (existingData.state !== 'processing') throw new Error('payment_intent_claim_invalid_state');
  if (!paymentIntentClaimIsStale(existingData)) return { state: 'processing' };

  const previousClaimedAt = existingData.claimed_at;
  if (typeof previousClaimedAt !== 'string') return { state: 'processing' };
  const previousRevision = paymentIntentClaimRevision(existingData);
  const reclaimedData = paymentIntentClaimData(
    pi.id,
    event.id,
    token,
    paymentIntentPurchaseSideEffectsAttempted(existingData),
    (previousRevision ?? 0) + 1,
  );
  let reclaimQuery = supabase
    .from('events')
    .update({ data: reclaimedData })
    .eq('stripe_event_id', key)
    .eq('data->>state', 'processing')
    .eq('data->>claimed_at', previousClaimedAt);
  reclaimQuery = previousRevision !== undefined
    ? reclaimQuery.eq('data->>revision', String(previousRevision))
    : reclaimQuery.eq('data->>awin_attempted', existingData.awin_attempted === true ? 'true' : 'false');
  const { data: reclaimed, error: reclaimError } = await reclaimQuery.select('id').maybeSingle();
  if (reclaimError) throw new Error(`payment_intent_claim_reclaim_failed: ${reclaimError.message}`);
  return reclaimed
    ? { state: 'claimed', claim: { key, token, data: reclaimedData } }
    : { state: 'processing' };
}

async function updatePaymentIntentClaim(
  supabase: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
  data: Record<string, unknown>,
  action: string,
) {
  const previousRevision = paymentIntentClaimRevision(claim.data);
  const nextData = { ...data, revision: (previousRevision ?? 0) + 1 };
  let updateQuery = supabase
    .from('events')
    .update({ data: nextData })
    .eq('stripe_event_id', claim.key)
    .eq('data->>state', 'processing')
    .eq('data->>claim_token', claim.token);
  updateQuery = previousRevision !== undefined
    ? updateQuery.eq('data->>revision', String(previousRevision))
    : updateQuery.eq('data->>claimed_at', String(claim.data.claimed_at));
  const { data: updated, error } = await updateQuery.select('id').maybeSingle();
  if (error || !updated) throw new Error(`payment_intent_claim_${action}_failed: ${error?.message ?? 'claim lost'}`);
  return nextData;
}

async function completePaymentIntentClaim(
  supabase: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
) {
  await updatePaymentIntentClaim(supabase, claim, {
    ...claim.data,
    state: 'completed',
    completed_at: new Date().toISOString(),
  }, 'complete');
}

async function markPaymentIntentPurchaseSideEffectsAttempted(
  supabase: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
) {
  claim.data = await updatePaymentIntentClaim(
    supabase,
    claim,
    withPaymentIntentPurchaseSideEffectsAttempted(claim.data),
    'purchase_side_effects_attempt',
  );
}

async function releasePaymentIntentClaim(
  supabase: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
) {
  const previousRevision = paymentIntentClaimRevision(claim.data);
  let releaseQuery = supabase
    .from('events')
    .delete()
    .eq('stripe_event_id', claim.key)
    .eq('data->>state', 'processing')
    .eq('data->>claim_token', claim.token);
  releaseQuery = previousRevision !== undefined
    ? releaseQuery.eq('data->>revision', String(previousRevision))
    : releaseQuery.eq('data->>claimed_at', String(claim.data.claimed_at));
  const { data: released, error } = await releaseQuery.select('id').maybeSingle();
  if (error || !released) throw new Error(`payment_intent_claim_release_failed: ${error?.message ?? 'claim lost'}`);
}

async function sha256hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value.trim().toLowerCase());
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

const TIKTOK_PIXEL_ID = 'D8NHU2RC77UCVEHVNJNG';

async function sendTikTokPurchaseEvent(opts: {
  email?: string | null;
  phone?: string | null;
  kitId?: string | null;
  kitName: string;
  items?: Array<KitItem | BasketEmailItem>;
  amountPence: number;
  eventId: string;
  ttclid?: string | null;
  ttp?: string | null;
}) {
  const accessToken = Deno.env.get('TIKTOK_EVENTS_ACCESS_TOKEN');
  if (!accessToken) { console.warn('TIKTOK_EVENTS_ACCESS_TOKEN not set — skipping TikTok event'); return; }

  // Hashed PII + raw click identifiers. ttclid/ttp are NOT hashed.
  const user: Record<string, string> = {};
  if (opts.email)  user['email']  = await sha256hex(opts.email);
  if (opts.phone)  user['phone']  = await sha256hex(opts.phone.replace(/\D/g, ''));
  if (opts.ttclid) user['ttclid'] = opts.ttclid;
  if (opts.ttp)    user['ttp']    = opts.ttp;

  const testEventCode = Deno.env.get('TIKTOK_TEST_EVENT_CODE');

  try {
    // Events API v1.3: event wrapped in data[], event_source_id = pixel code.
    const res = await fetch('https://business-api.tiktok.com/open_api/v1.3/event/track/', {
      method: 'POST',
      headers: { 'Access-Token': accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_source: 'web',
        event_source_id: TIKTOK_PIXEL_ID,
        ...(testEventCode ? { test_event_code: testEventCode } : {}),
        data: [{
          event: 'CompletePayment',
          event_time: Math.floor(Date.now() / 1000),
          event_id: opts.eventId,
          user,
          properties: {
            currency: 'GBP',
            value: Number((opts.amountPence / 100).toFixed(2)),
            contents: opts.items ? opts.items.map(item => ({content_id:'id' in item ? item.id : item.kit_id,content_type:'product',content_name:'name' in item ? item.name : item.kit_id.toUpperCase(),quantity:item.quantity,price:item.unit_amount_pence/100})) : [{
              content_id: opts.kitId ?? 'unknown',
              content_type: 'product',
              content_name: opts.kitName,
            }],
          },
        }],
      }),
    });
    const result = await res.json();
    if (result.code !== 0) console.error('tiktok_events_api_error', res.status);
    else console.log('tiktok_events_api_ok', opts.eventId);
  } catch (err) {
    console.error('tiktok_events_api_throw', (err instanceof Error ? err.message : String(err)));
  }
}

async function sendMetaPurchaseEvent(opts: {
  customerId?: string | null;
  email?: string | null;
  phone?: string | null;
  kitId?: string | null;
  kitName: string;
  items?: Array<KitItem | BasketEmailItem>;
  amountPence: number;
  eventId: string;
  fbp?: string | null;
  fbc?: string | null;
}) {
  const accessToken = Deno.env.get('META_CAPI_ACCESS_TOKEN');
  if (!accessToken) { console.warn('META_CAPI_ACCESS_TOKEN not set — skipping Meta event'); return; }

  const userData: Record<string, string[] | string> = {};
  if (opts.email) userData['em'] = [await sha256hex(opts.email.trim().toLowerCase())];
  if (opts.phone) userData['ph'] = [await sha256hex(opts.phone.replace(/\D/g, ''))];
  if (opts.fbp) userData['fbp'] = opts.fbp;
  if (opts.fbc) userData['fbc'] = opts.fbc;
  if (opts.customerId && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(opts.customerId)) {
    userData['external_id'] = [await sha256hex(`solum:customer:${opts.customerId}`)];
  }

  try {
    const res = await fetch('https://graph.facebook.com/v21.0/690345887768095/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_token: accessToken,
        data: [{
          event_name: 'Purchase',
          event_time: Math.floor(Date.now() / 1000),
          event_id: opts.eventId,
          event_source_url: 'https://bysolum.co.uk/buy',
          action_source: 'website',
          user_data: userData,
          custom_data: {
            currency: 'GBP',
            value: parseFloat((opts.amountPence / 100).toFixed(2)),
            content_name: opts.kitName,
            content_type: 'product',
            content_ids: opts.items ? opts.items.map(item=>'id' in item ? item.id : item.kit_id) : [opts.kitId ?? 'unknown'],
            ...(opts.items ? {contents:opts.items.map(item=>({id:'id' in item ? item.id : item.kit_id,quantity:item.quantity,item_price:item.unit_amount_pence/100})),num_items:opts.items.reduce((sum,item)=>sum+item.quantity,0)} : {}),
          },
        }],
      }),
    });
    const result = await res.json();
    if (!res.ok || result.error || !(result.events_received > 0)) console.error('meta_capi_error', res.status);
    else console.log('meta_capi_ok', opts.eventId, result.events_received, {
      has_fbp: Boolean(userData.fbp),
      has_external_id: Boolean(userData.external_id),
    });
  } catch (err) {
    console.error('meta_capi_throw', (err instanceof Error ? err.message : String(err)));
  }
}

async function handleMultiKitOrderFromPI(
  eventPi: Stripe.PaymentIntent,
  db: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
) {
  // In-flight paid attempts remain processable after checkout flags are disabled.
  if (!multiKitEnvironmentAllowed()) throw new Error('multi_kit_environment_forbidden');
  const pi = await stripe.paymentIntents.retrieve(eventPi.id);
  if (!multiKitPaymentModeAllowed(pi.livemode) || pi.metadata?.checkout_flow !== 'multi_kit_v1') throw new Error('multi_kit_payment_forbidden');
  const attemptId = pi.metadata?.multi_kit_attempt_id;
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(attemptId ?? '')) throw new Error('multi_kit_attempt_required');
  const {data:attempt,error:attemptError} = await db.from('checkout_multi_attempts').select('*').eq('id',attemptId).single();
  if (attemptError || !attempt) throw new Error('multi_kit_attempt_lookup_failed');
  verifyMultiKitPayment(pi,attempt);
  const address = verifiedMultiKitShipping(pi);
  const {email:metaEmail,first_name,last_name,source,phone,site_host,dispatch_date,arrival_date,ttclid,ttp,fbp,fbc,awc,awin_channel} = pi.metadata;
  const email = (attempt.promo_claim_id ? metaEmail : (pi.receipt_email ?? metaEmail))?.trim().toLowerCase();
  if (!email) throw new Error('multi_kit_customer_email_required');
  verifyPromoPaidEmail(attempt,email);
  const {data:customer,error:customerError} = await db.from('customers').upsert({email,first_name,last_name:last_name || null,stripe_customer_id:attempt.stripe_customer_id},{onConflict:'email'}).select('id').single();
  if (customerError || !customer) throw new Error('multi_kit_customer_upsert_failed');
  const {data:order,error:orderError} = await db.rpc('finalise_multi_kit_order',{
    p_attempt_id:attempt.id,p_payment_id:pi.id,p_customer_id:customer.id,p_amount_pence:pi.amount,p_address:address,p_source:source || null,
  });
  if (orderError || !order?.id) throw new Error('multi_kit_order_finalisation_failed');
  await db.from('leads').update({checkout_status:'completed',updated_at:new Date().toISOString()}).eq('stripe_session_id',pi.id);
  const {error:addressError} = await db.from('addresses').upsert({customer_id:customer.id,stripe_session_id:pi.id,...address,is_current:true,updated_at:new Date().toISOString()},{onConflict:'stripe_session_id'});
  if (addressError) throw new Error('multi_kit_address_upsert_failed');
  // Refund-before-order reconciliation is committed by finalization. Do not send
  // confirmations or conversions for an order that was already fully refunded.
  const {data:stored,error:storedError} = await db.from('orders').select('status').eq('id',order.id).single();
  if (storedError || !stored) throw new Error('multi_kit_order_status_read_failed');
  if (stored.status === 'refunded') return;
  const eligibility = classifyAwinEligibility({
    livemode: pi.livemode,
    awc,
    channel: awin_channel,
  });
  if (eligibility.eligible) {
    const discountPence = validatedIntegerMetadata(pi.metadata.discount_amount_pence, 0);
    const deliveryPence = validatedIntegerMetadata(pi.metadata.delivery_amount_pence, 0);
    const vatEffectiveAt = Deno.env.get('SOLUM_VAT_EFFECTIVE_AT');
    const vatRateBps = validatedIntegerMetadata(Deno.env.get('SOLUM_VAT_RATE_BPS'), 0);
    const commission = calculateAwinCommissionableAmount({
      customerPaidPence: pi.amount,
      discountPence,
      deliveryPence,
      paidAt: paymentIntentCreatedAt(pi.created),
      vatEffectiveAt: vatEffectiveAt || null,
      vatRateBps,
    });
    await classifyThenEnqueueAwinConversion(db as never, customer.id, order, {
      orderRef: pi.id,
      orderId: order.id,
      customerPaidPence: pi.amount,
      discountPence,
      deliveryPence,
      vatPence: commission.vatPence,
      amountPence: commission.commissionablePence,
      voucherCode: validatedVoucher(pi.metadata.voucher_code),
      financialBasisVersion: 'solum-commission-v1',
      currency: 'GBP',
      channel: awin_channel as 'aw' | 'display' | 'ppc' | 'email',
      awc: awc!,
    });
  }

  await deliverPaidOrderEmails(db,{
    orderId:order.id,livemode:pi.livemode,customerEmail:email,firstName:escapeEmailText(first_name || 'there'),kitId:'',
    orderRef:pi.id.slice(-8).toUpperCase(),amountPence:order.amount_pence,isOneTime:true,dispatchDate:dispatch_date,arrivalDate:arrival_date,
    multiKit:{items:order.items,address:order.shipping_address,...(order.promo ? {promo:order.promo} : {})},
  });
  if (shouldSendExternalPurchaseSideEffects({livemode:pi.livemode,orderAlreadyExists:false,purchaseSideEffectsAttempted:paymentIntentPurchaseSideEffectsAttempted(claim.data)})) {
    await markPaymentIntentPurchaseSideEffectsAttempted(db,claim);
    const common={email,phone,items:order.items,kitName:multiKitSummary(order.items),amountPence:order.amount_pence,eventId:pi.id};
    await sendTikTokPurchaseEvent({...common,ttclid,ttp});
    await sendMetaPurchaseEvent({...common,customerId:customer.id,fbp,fbc});
    await sendPosthogPurchase({email,items:order.items,amountPence:order.amount_pence,source,piId:pi.id,host:site_host || undefined});
  }
}

async function handleOneTimeOrderFromPI(
  pi: Stripe.PaymentIntent,
  supabase: ReturnType<typeof createClient<any>>,
  claim: PaymentIntentClaim,
) {
  const { kit_id, first_name, last_name, source, email: metaEmail, phone, site_host, dispatch_date, arrival_date, ttclid, ttp, fbp, fbc, awc, awin_channel } = pi.metadata ?? {};
  const email = (pi.receipt_email ?? metaEmail)?.trim().toLowerCase();
  const stripe_customer_id = pi.customer as string;

  if (!pi.id) throw new Error('one_time_order_from_pi_missing_id');

  // Existing orders resume only the idempotent address/Awin finalisation below.
  const { data: existingOrder, error: existingOrderError } = await supabase
    .from('orders')
    .select('id, customer_id, created_at')
    .eq('stripe_payment_id', pi.id)
    .eq('order_type', 'first_box')
    .maybeSingle();
  if (existingOrderError) throw new Error(`one_time_pi_order_lookup_failed: ${existingOrderError.message}`);

  let order = existingOrder;
  let customerId = existingOrder?.customer_id;
  if (!order) {
    const { data: customer, error: customerErr } = await supabase
      .from('customers')
      .upsert({
        email,
        first_name,
        last_name: last_name || null,
        stripe_customer_id,
        kit_id,
      }, { onConflict: 'email' })
      .select()
      .single();
    if (!customer) throw new Error(`one_time_pi_customer_upsert_failed: ${customerErr?.message}`);
    customerId = customer.id;

    const { data: newOrder, error: orderErr } = await supabase.from('orders').insert({
      customer_id: customer.id,
      subscription_id: null,
      stripe_payment_id: pi.id,
      kit_id,
      order_type: 'first_box',
      box_number: null,
      amount_pence: pi.amount,
      status: 'paid',
      source,
    }).select('id, customer_id, created_at').single();
    if (orderErr || !newOrder) throw new Error(`one_time_pi_order_insert_failed: ${orderErr?.message ?? 'missing order'}`);
    order = newOrder;

    if (kit_id) {
      await deductInventory(supabase, kit_id, 'first_box', newOrder.id);

    }

    await supabase.from('leads')
      .update({ checkout_status: 'completed', updated_at: new Date().toISOString() })
      .eq('stripe_session_id', pi.id);
  }
  if (!customerId) throw new Error('one_time_pi_order_missing_customer');
  if (!order) throw new Error('one_time_pi_order_missing_order');
  if (kit_id) await deductKitInventory(supabase, order.id, kit_id, pi.id);
  const canonicalOrder = order as unknown as { id: string; created_at: string };

  // Store shipping address from pi.shipping before non-critical delivery events.
  const sh = pi.shipping;
  if (sh?.address) {
    const { error: addressErr } = await supabase.from('addresses').upsert({
      customer_id: customerId,
      stripe_session_id: pi.id,
      name: sh.name ?? '',
      line1: sh.address.line1 ?? '',
      line2: sh.address.line2 ?? null,
      city: sh.address.city ?? '',
      postcode: sh.address.postal_code ?? '',
      country: sh.address.country ?? 'GB',
      phone: phone ?? null,
      is_current: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'stripe_session_id' });
    if (addressErr) throw new Error(`one_time_pi_address_upsert_failed: ${addressErr.message}`);
  }

  const eligibility = classifyAwinEligibility({
    livemode: pi.livemode,
    awc,
    channel: awin_channel,
  });
  if (eligibility.eligible) {
    const discountPence = validatedIntegerMetadata(pi.metadata.discount_amount_pence, 0);
    const deliveryPence = validatedIntegerMetadata(pi.metadata.delivery_amount_pence, 0);
    const vatEffectiveAt = Deno.env.get('SOLUM_VAT_EFFECTIVE_AT');
    const vatRateBps = validatedIntegerMetadata(Deno.env.get('SOLUM_VAT_RATE_BPS'), 0);
    const commission = calculateAwinCommissionableAmount({
      customerPaidPence: pi.amount,
      discountPence,
      deliveryPence,
      paidAt: paymentIntentCreatedAt(pi.created),
      vatEffectiveAt: vatEffectiveAt || null,
      vatRateBps,
    });
    await classifyThenEnqueueAwinConversion(supabase as never, customerId, canonicalOrder, {
      orderRef: pi.id,
      orderId: canonicalOrder.id,
      customerPaidPence: pi.amount,
      discountPence,
      deliveryPence,
      vatPence: commission.vatPence,
      amountPence: commission.commissionablePence,
      voucherCode: validatedVoucher(pi.metadata.voucher_code),
      financialBasisVersion: 'solum-commission-v1',
      currency: 'GBP',
      channel: awin_channel as 'aw' | 'display' | 'ppc' | 'email',
      awc: awc!,
    });
  }

  await deliverPaidOrderEmails(supabase, {
    orderId: canonicalOrder.id,
    livemode: pi.livemode,
    customerEmail: email,
    firstName: first_name ?? 'there',
    kitId: kit_id ?? '',
    orderRef: pi.id.slice(-8).toUpperCase(),
    amountPence: pi.amount,
    isOneTime: true,
    dispatchDate: dispatch_date,
    arrivalDate: arrival_date,
  });

  // The durable claim marker, not order novelty, is the at-most-once gate for
  // non-email purchase side effects. Email delivery has its own durable state.
  if (email && shouldSendExternalPurchaseSideEffects({
    livemode: pi.livemode,
    orderAlreadyExists: existingOrder !== null,
    purchaseSideEffectsAttempted:
      paymentIntentPurchaseSideEffectsAttempted(claim.data),
  })) {
    await markPaymentIntentPurchaseSideEffectsAttempted(supabase, claim);
    await sendTikTokPurchaseEvent({ email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: pi.amount, eventId: pi.id, ttclid, ttp });
    await sendMetaPurchaseEvent({ customerId, email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: pi.amount, eventId: pi.id, fbp, fbc });
    await sendPosthogPurchase({ email, kitId: kit_id, amountPence: pi.amount, source, piId: pi.id, host: site_host || undefined });
  }

}

async function handleOneTimeOrder(
  session: Stripe.Checkout.Session,
  supabase: ReturnType<typeof createClient<any>>,
) {
  const { kit_id, first_name, last_name, source, site_host } = session.metadata ?? {};
  const email = (session.customer_details?.email ?? session.customer_email)?.trim().toLowerCase();
  const phone = session.customer_details?.phone ?? null;
  const stripe_customer_id = session.customer as string;

  // Upsert customer (no subscription fields)
  const { data: customer, error: customerErr } = await supabase
    .from('customers')
    .upsert({
      email,
      first_name,
      last_name: last_name || null,
      stripe_customer_id,
      kit_id,
    }, { onConflict: 'email' })
    .select()
    .single();

  if (!customer) throw new Error(`one_time_customer_upsert_failed: ${customerErr?.message}`);

  const paymentIntentId = session.payment_intent as string;
  if (!paymentIntentId) throw new Error('one_time_order_missing_payment_intent');

  // Existing orders may still have pending email delivery after a webhook retry.
  const { data: existingOrder } = await supabase
    .from('orders')
    .select('id')
    .eq('stripe_payment_id', paymentIntentId)
    .eq('order_type', 'first_box')
    .maybeSingle();

  let order = existingOrder;
  if (!order) {
    const { data: newOrder, error: orderErr } = await supabase.from('orders').insert({
      customer_id: customer.id,
      subscription_id: null,
      stripe_payment_id: paymentIntentId,
      kit_id,
      order_type: 'first_box',
      box_number: null,
      amount_pence: session.amount_total ?? 0,
      status: 'paid',
      source,
    }).select('id').single();
    if (orderErr || !newOrder) throw new Error(`one_time_order_insert_failed: ${orderErr?.message ?? 'missing order'}`);
    order = newOrder;
  }

  // Deduct inventory
  if (!existingOrder && kit_id && order?.id) {
    await deductInventory(supabase, kit_id, 'first_box', order.id);

  }

  if (kit_id && order?.id) await deductKitInventory(supabase, order.id, kit_id, session.id);

  // Mark lead completed
  await supabase.from('leads')
    .update({ checkout_status: 'completed', updated_at: new Date().toISOString() })
    .eq('stripe_session_id', session.id);

  if (order) {
    await deliverPaidOrderEmails(supabase, {
      orderId: order.id,
      livemode: session.livemode,
      customerEmail: email,
      firstName: first_name ?? 'there',
      kitId: kit_id ?? '',
      orderRef: session.id.slice(-8).toUpperCase(),
      amountPence: session.amount_total ?? 0,
      isOneTime: true,
    });
  }

  // Keep non-email external side effects restricted to live, customer-identified orders.
  if (email && order && !existingOrder && shouldSendExternalPurchaseSideEffects(session.livemode)) {
    await sendTikTokPurchaseEvent({ email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: session.amount_total ?? 0, eventId: paymentIntentId });
    await sendMetaPurchaseEvent({ customerId: customer.id, email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: session.amount_total ?? 0, eventId: paymentIntentId, fbp: session.metadata?.fbp, fbc: session.metadata?.fbc });
    await sendPosthogPurchase({ email, kitId: kit_id, amountPence: session.amount_total ?? 0, source, piId: paymentIntentId, host: site_host || undefined });
  }

  // Store shipping address
  const sd = (session as any).collected_information?.shipping_details ?? session.shipping_details;
  if (sd?.address && customer) {
    await supabase.from('addresses').upsert({
      customer_id: customer.id,
      stripe_session_id: session.id,
      name: sd.name ?? '',
      line1: sd.address.line1 ?? '',
      line2: sd.address.line2 ?? null,
      city: sd.address.city ?? '',
      postcode: sd.address.postal_code ?? '',
      country: sd.address.country ?? 'GB',
      phone,
      is_current: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'stripe_session_id' });
  }
}

const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')!;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

Deno.serve(async (req) => {
  const sig = req.headers.get('stripe-signature')!;
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await verifyStripeWebhookWithDevelopmentFallback({
      body,
      signature: sig,
      primarySecret: webhookSecret,
      supabaseUrl: Deno.env.get('SUPABASE_URL'),
      acceptanceSecret: Deno.env.get('STRIPE_ACCEPTANCE_WEBHOOK_SECRET'),
      construct: (payload, signature, secret) =>
        stripe.webhooks.constructEventAsync(payload, signature, secret),
    });
  } catch (err) {
    return new Response(`Webhook error: ${(err instanceof Error ? err.message : String(err))}`, { status: 400 });
  }

  try {
    switch (event.type) {

      case 'checkout.session.async_payment_succeeded':
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if(session.payment_status !== 'paid') break;
        const { kit_id, first_name, last_name, birth_year, birth_month, first_charge_ts, monthly_pence } = session.metadata ?? {};
        const email = (session.customer_details?.email ?? session.customer_email)?.trim().toLowerCase();
        const phone = session.customer_details?.phone ?? null;
        const stripe_customer_id = session.customer as string;

        // One-time purchase: source present in metadata → skip subscription creation
        if (session.metadata?.source) {
          await handleOneTimeOrder(session, supabase);
          break;
        }

        // Payment mode: session.subscription is null — create subscription using saved card
        let stripe_subscription_id = session.subscription as string | null;
        if (!stripe_subscription_id && session.payment_intent) {
          try {
            const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
            stripe_subscription_id = await ensureCheckoutSubscription(supabase,stripe,pi,session.metadata ?? {});
          } catch (subErr) {
            console.error('SUBSCRIPTION_CREATE_ERROR', (subErr instanceof Error ? subErr.message : String(subErr)), { stripe_customer_id, kit_id });
            throw subErr;
          }
        }

        // Upsert customer
        const { data: customer, error: customerErr } = await supabase
          .from('customers')
          .upsert({
            email,
            first_name,
            last_name,
            birth_year: birth_year ? parseInt(birth_year) : null,
            birth_month: birth_month ? parseInt(birth_month) : null,
            stripe_customer_id,
            kit_id,
            subscribed_at: new Date().toISOString(),
          }, { onConflict: 'email' })
          .select()
          .single();

        if (!customer) throw new Error(`customer_upsert_failed: ${customerErr?.message} — email=${email} stripe_cid=${stripe_customer_id}`);

        // Look up any previous subscriptions for this customer to track returning customers
        const { data: previousSubs } = await supabase
          .from('subscriptions')
          .select('id, subscription_number')
          .eq('customer_id', customer.id)
          .order('subscription_number', { ascending: false })
          .limit(1);

        const previousSub = previousSubs?.[0] ?? null;
        const subscriptionNumber = previousSub ? previousSub.subscription_number + 1 : 1;

        // Upsert subscription record — idempotent so webhook replays don't crash
        const { data: sub } = await supabase
          .from('subscriptions')
          .upsert({
            customer_id: customer.id,
            stripe_subscription_id,
            kit_id,
            status: 'active',
            months_active: 0,
            subscription_number: subscriptionNumber,
            previous_subscription_id: previousSub?.id ?? null,
            payment_status: 'active',
            last_payment_at: new Date().toISOString(),
          }, { onConflict: 'stripe_subscription_id' })
          .select()
          .single();

        // Set next_payment_due from the subscription's trial_end (= first billing date)
        if (sub) {
          try {
            const stripeSub = await stripe.subscriptions.retrieve(stripe_subscription_id);
            if (stripeSub.trial_end) {
              await supabase.from('subscriptions').update({
                next_payment_due: new Date(stripeSub.trial_end * 1000).toISOString(),
              }).eq('id', sub.id);
            }
          } catch { /* non-critical */ }
        }

        // Create first_box order only if it doesn't already exist
        const { data: existingOrder } = await supabase
          .from('orders')
          .select('id')
          .eq('stripe_payment_id', session.payment_intent as string)
          .eq('order_type', 'first_box')
          .maybeSingle();

        let firstBoxOrderId: string | null = existingOrder?.id ?? null;
        if (!existingOrder) {
          const { data: newOrder, error: firstBoxInsertError } = await supabase.from('orders').insert({
            customer_id: customer.id,
            subscription_id: sub?.id,
            stripe_payment_id: session.payment_intent as string,
            kit_id,
            order_type: 'first_box',
            box_number: null,
            amount_pence: session.amount_total ?? 0,
            status: 'paid',
          }).select('id').single();
          if(firstBoxInsertError || !newOrder) throw new Error('first_box_order_insert_failed');
          firstBoxOrderId = newOrder.id;
        }

        // Log first-box payment attempt
        if (!existingOrder && session.payment_status === 'paid' && customer) {
          await supabase.from('payment_attempts').insert({
            customer_id: customer.id,
            order_id: firstBoxOrderId,
            stripe_invoice_id: (session.invoice as string) ?? null,
            stripe_payment_intent_id: (session.payment_intent as string) ?? null,
            amount_pence: session.amount_total ?? 0,
            status: 'succeeded',
            attempt_number: 1,
          }).select();
        }

        // Deduct first-box inventory
        if (!existingOrder && kit_id && sub?.id) {
          await deductInventory(supabase, kit_id, 'first_box', sub.id);

        }

        // Mark lead as completed
        if (firstBoxOrderId && kit_id) await deductKitInventory(supabase, firstBoxOrderId, kit_id, session.id);

        await supabase.from('leads')
          .update({ checkout_status: 'completed', updated_at: new Date().toISOString() })
          .eq('stripe_session_id', session.id);

        if (firstBoxOrderId) {
          await deliverPaidOrderEmails(supabase, {
            orderId: firstBoxOrderId,
            livemode: session.livemode,
            customerEmail: email,
            firstName: first_name ?? 'there',
            kitId: kit_id ?? '',
            orderRef: session.id.slice(-8).toUpperCase(),
            amountPence: session.amount_total ?? 0,
            isOneTime: false,
          });
        }

        // Keep non-email external side effects restricted to the first live processing.
        if (email && !existingOrder && shouldSendExternalPurchaseSideEffects(session.livemode)) {
          await sendTikTokPurchaseEvent({ email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: session.amount_total ?? 0, eventId: session.payment_intent as string ?? session.id });
          await sendMetaPurchaseEvent({ customerId: customer.id, email, phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: session.amount_total ?? 0, eventId: session.payment_intent as string ?? session.id, fbp: session.metadata?.fbp, fbc: session.metadata?.fbc });
          await sendPosthogPurchase({ email, kitId: kit_id, amountPence: session.amount_total ?? 0, source: 'subscription', piId: session.payment_intent as string ?? session.id });
        }

        // Store shipping address (null guard + idempotency via stripe_session_id unique index)
        // Stripe API 2026-02+ moved shipping_details into collected_information; fall back to top-level for older sessions
        const sd = (session as any).collected_information?.shipping_details ?? session.shipping_details;
        if (sd?.address && customer) {
          const { error: addrErr } = await supabase.from('addresses').upsert({
            customer_id:       customer.id,
            stripe_session_id: session.id,
            name:              sd.name ?? '',
            line1:             sd.address.line1 ?? '',
            line2:             sd.address.line2 ?? null,
            city:              sd.address.city ?? '',
            postcode:          sd.address.postal_code ?? '',
            country:           sd.address.country ?? 'GB',
            phone:             phone,
            is_current:        true,
            updated_at:        new Date().toISOString(),
          }, { onConflict: 'stripe_session_id' });
          if (addrErr) console.error('address_insert_error', JSON.stringify(addrErr));
        } else {
          console.warn('No shipping_details on session', session.id);
        }

        break;
      }

      case 'payment_intent.succeeded': {
        // Fires for integrated checkout (non-redirect flow using PaymentElement)
        const pi = event.data.object as Stripe.PaymentIntent;

        if (pi.metadata?.checkout_flow === BASKET_FLOW) {
          const mode = basketPaymentMode();
          if (!mode || pi.livemode !== (mode === 'live')) throw new Error('basket_payment_mode_mismatch');
          const verifiedIntent = await stripe.paymentIntents.retrieve(pi.id);
          const basket = await settleBasketIntent(supabase, verifiedIntent);
          if (!pi.livemode || basket.state !== 'paid') break;
          const result = await claimPaymentIntent(supabase, event, pi);
          if (result.state === 'completed') break;
          if (result.state === 'processing') throw new Error('payment_intent_claim_processing');
          const claim = result.claim;
          try {
            const { data: order, error: orderError } = await supabase.from('orders')
              .select('id,customer_id,status,shipping_address,amount_pence').eq('id', basket.order_id).single();
            if (orderError || !order) throw new Error('basket_order_lookup_failed');
            if (order.status === 'paid') {
              const email = String(basket.buyer.email ?? '').trim().toLowerCase();
              const items = basket.quote.items as BasketEmailItem[];
              const breakdown = { ...basket.quote, items, address: order.shipping_address };
              await deliverPaidOrderEmails(supabase, {
                orderId: order.id, livemode: true, customerEmail: email,
                firstName: escapeEmailText(basket.buyer.first_name || 'there'), kitId: '',
                orderRef: order.id.slice(-8).toUpperCase(), amountPence: order.amount_pence,
                isOneTime: true, basket: breakdown,
              });
              if (!paymentIntentPurchaseSideEffectsAttempted(claim.data)) {
                await markPaymentIntentPurchaseSideEffectsAttempted(supabase, claim);
                const discount = (basket.quote.subtotal_pence-basket.quote.discount_pence)/basket.quote.subtotal_pence;
                const analyticsItems = items.map(item=>({...item,unit_amount_pence:Math.round(item.unit_amount_pence*discount)}));
                const common = { items:analyticsItems, kitName:'SOLUM basket', amountPence:order.amount_pence, eventId:pi.id };
                await sendMetaPurchaseEvent({ ...common, customerId:order.customer_id, fbp:verifiedIntent.metadata.fbp, fbc:verifiedIntent.metadata.fbc });
                await sendTikTokPurchaseEvent({ ...common, ttclid:pi.metadata.ttclid, ttp:pi.metadata.ttp });
                const anonymousId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pi.metadata.analytics_id ?? '')
                  ? pi.metadata.analytics_id : undefined;
                await sendPosthogPurchase({ anonymousId, items:analyticsItems, amountPence:order.amount_pence, source:'basket', piId:pi.id });
              }
            }
          } catch (error) {
            if (paymentIntentPurchaseSideEffectsAttempted(claim.data)) {
              await completePaymentIntentClaim(supabase, claim);
              console.error('basket_purchase_side_effect_attempt_failed', pi.id);
              break;
            }
            await releasePaymentIntentClaim(supabase, claim);
            throw error;
          }
          await completePaymentIntentClaim(supabase, claim);
          break;
        }
        if (pi.metadata?.checkout_flow === 'hosted') break;

        if (pi.metadata?.checkout_flow === 'multi_kit_v1') {
          const result = await claimPaymentIntent(supabase,event,pi);
          if (result.state === 'completed') break;
          if (result.state === 'processing') throw new Error('payment_intent_claim_processing');
          const claim = result.claim;
          try { await handleMultiKitOrderFromPI(pi,supabase,claim); }
          catch (error) {
            if (paymentIntentPurchaseSideEffectsAttempted(claim.data)) {
              await completePaymentIntentClaim(supabase,claim);
              console.error('payment_intent_purchase_side_effect_attempt_failed',pi.id);
              break;
            }
            await releasePaymentIntentClaim(supabase,claim);
            throw error;
          }
          await completePaymentIntentClaim(supabase,claim);
          break;
        }

        // Only process intents created by our checkout (has kit_id metadata)
        if (!pi.metadata?.kit_id) break;

        // One-time order (first_batch / gift / tiktok_shop) — no subscription
        const oneTimeSources = ['first_batch', 'gift', 'tiktok_shop'];
        if (pi.metadata?.source && oneTimeSources.includes(pi.metadata.source)) {
          const claimResult = await claimPaymentIntent(supabase, event, pi);
          if (claimResult.state === 'completed') break;
          if (claimResult.state === 'processing') throw new Error('payment_intent_claim_processing');
          const claim = claimResult.claim;
          try {
            await handleOneTimeOrderFromPI(pi, supabase, claim);
          } catch (err) {
            if (paymentIntentPurchaseSideEffectsAttempted(claim.data)) {
              await completePaymentIntentClaim(supabase, claim);
              console.error('payment_intent_purchase_side_effect_attempt_failed', pi.id);
              break;
            }
            try {
              await releasePaymentIntentClaim(supabase, claim);
            } catch (releaseErr) {
              throw new Error(`payment_intent_handler_failed: ${err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)}; ${releaseErr instanceof Error ? releaseErr.message : String(releaseErr)}`);
            }
            throw err;
          }
          await completePaymentIntentClaim(supabase, claim);
          break;
        }

        const { kit_id, email, first_name, last_name, birth_year, birth_month, first_charge_ts, monthly_pence, phone } = pi.metadata;
        const stripe_customer_id = pi.customer as string;

        // Upsert customer
        const { data: customer, error: customerErr } = await supabase
          .from('customers')
          .upsert({
            email: email?.trim().toLowerCase(),
            first_name,
            last_name: last_name || null,
            birth_year: birth_year ? parseInt(birth_year) : null,
            birth_month: birth_month ? parseInt(birth_month) : null,
            phone: phone || null,
            stripe_customer_id,
            kit_id,
            subscribed_at: new Date().toISOString(),
          }, { onConflict: 'email' })
          .select()
          .single();

        if (!customer) {
          console.error('PI_CUSTOMER_UPSERT_FAILED', customerErr?.message, { stripe_customer_id });
          break;
        }

        // Create Stripe subscription using saved card
        let stripe_subscription_id: string | null = null;
        try {
          stripe_subscription_id = await ensureCheckoutSubscription(supabase,stripe,pi,pi.metadata);
        } catch (subErr) {
          console.error('PI_SUBSCRIPTION_CREATE_ERROR', (subErr instanceof Error ? subErr.message : String(subErr)), { stripe_customer_id, kit_id });
          throw subErr;
        }

        // Look up prior subscriptions for numbering
        const { data: previousSubs } = await supabase
          .from('subscriptions')
          .select('id, subscription_number')
          .eq('customer_id', customer.id)
          .order('subscription_number', { ascending: false })
          .limit(1);

        const subscriptionNumber = previousSubs?.[0] ? previousSubs[0].subscription_number + 1 : 1;

        const { data: sub } = await supabase
          .from('subscriptions')
          .upsert({
            customer_id: customer.id,
            stripe_subscription_id,
            kit_id,
            status: 'active',
            months_active: 0,
            subscription_number: subscriptionNumber,
            payment_status: 'active',
            last_payment_at: new Date().toISOString(),
          }, { onConflict: 'stripe_subscription_id' })
          .select()
          .single();

        // Set next_payment_due from trial_end
        if (sub && stripe_subscription_id) {
          try {
            const stripeSub = await stripe.subscriptions.retrieve(stripe_subscription_id);
            if (stripeSub.trial_end) {
              await supabase.from('subscriptions').update({
                next_payment_due: new Date(stripeSub.trial_end * 1000).toISOString(),
              }).eq('id', sub.id);
            }
          } catch { /* non-critical */ }
        }

        // Check idempotency — don't double-create orders on webhook replay
        const { data: existingOrder } = await supabase
          .from('orders')
          .select('id')
          .eq('stripe_payment_id', pi.id)
          .eq('order_type', 'first_box')
          .maybeSingle();

        let subFirstBoxOrderId: string | null = existingOrder?.id ?? null;
        if (!existingOrder) {
          const { data: newSubOrder, error: subOrderInsertError } = await supabase.from('orders').insert({
            customer_id: customer.id,
            subscription_id: sub?.id,
            stripe_payment_id: pi.id,
            kit_id,
            order_type: 'first_box',
            box_number: null,
            amount_pence: pi.amount,
            status: 'paid',
          }).select('id').single();
          if(subOrderInsertError || !newSubOrder) throw new Error('subscription_order_insert_failed');
          subFirstBoxOrderId = newSubOrder.id;
        }

        // Deduct inventory
        if (!existingOrder && kit_id && sub?.id) {
          await deductInventory(supabase, kit_id, 'first_box', sub.id);

        }

        // Mark lead completed
        await supabase.from('leads')
          .update({ checkout_status: 'completed', updated_at: new Date().toISOString() })
          .eq('stripe_customer_id', stripe_customer_id);

        if (subFirstBoxOrderId) {
          await deliverPaidOrderEmails(supabase, {
            orderId: subFirstBoxOrderId,
            livemode: pi.livemode,
            customerEmail: email?.trim().toLowerCase(),
            firstName: first_name ?? 'there',
            kitId: kit_id ?? '',
            orderRef: pi.id.slice(-8).toUpperCase(),
            amountPence: pi.amount,
            isOneTime: false,
          });
        }

        // Keep non-email external side effects restricted to the first live processing.
        if (subFirstBoxOrderId && kit_id) await deductKitInventory(supabase, subFirstBoxOrderId, kit_id, pi.id);

        if (!existingOrder && shouldSendExternalPurchaseSideEffects(pi.livemode)) {
          await sendTikTokPurchaseEvent({ email: email?.trim().toLowerCase(), phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: pi.amount, eventId: pi.id });
          await sendMetaPurchaseEvent({ customerId: customer.id, email: email?.trim().toLowerCase(), phone, kitId: kit_id, kitName: KIT_NAMES[kit_id ?? ''] ?? 'SOLUM', amountPence: pi.amount, eventId: pi.id, fbp: pi.metadata?.fbp, fbc: pi.metadata?.fbc });
          await sendPosthogPurchase({ email: email?.trim().toLowerCase(), kitId: kit_id, amountPence: pi.amount, source: 'subscription', piId: pi.id });
        }

        // Store address from pi.shipping
        const piShipping = pi.shipping;
        if (piShipping?.address && customer) {
          await supabase.from('addresses').upsert({
            customer_id:       customer.id,
            stripe_session_id: pi.id,
            name:              piShipping.name ?? '',
            line1:             piShipping.address.line1 ?? '',
            line2:             piShipping.address.line2 ?? null,
            city:              piShipping.address.city ?? '',
            postcode:          piShipping.address.postal_code ?? '',
            country:           piShipping.address.country ?? 'GB',
            phone:             phone || null,
            is_current:        true,
            updated_at:        new Date().toISOString(),
          }, { onConflict: 'stripe_session_id' });
        }

        break;
      }

      case 'invoice.paid': {
        // Fires each month after the first — create a refill order and increment months_active
        const invoice = event.data.object as Stripe.Invoice;
        const stripe_subscription_id = invoice.subscription as string;

        const { data: sub } = await supabase
          .from('subscriptions')
          .select('*, customers(*)')
          .eq('stripe_subscription_id', stripe_subscription_id)
          .single();

        if (!sub) break;

        // Don't double-count the first invoice (covered by checkout.session.completed)
        if (invoice.billing_reason === 'subscription_create') break;

        const months_active = sub.months_active + 1;

        await supabase
          .from('subscriptions')
          .update({
            months_active,
            current_period_start: new Date(invoice.period_start * 1000).toISOString(),
            current_period_end:   new Date(invoice.period_end   * 1000).toISOString(),
          })
          .eq('id', sub.id);

        const { data: refillOrder } = await supabase.from('orders').insert({
          customer_id: sub.customer_id,
          subscription_id: sub.id,
          stripe_payment_id: invoice.payment_intent as string,
          kit_id: sub.kit_id,
          order_type: 'refill',
          box_number: months_active,
          amount_pence: invoice.amount_paid,
          status: 'paid',
        }).select().single();

        // Deduct refill inventory
        if (sub.kit_id && refillOrder?.id) {
          await deductInventory(supabase, sub.kit_id, 'refill', refillOrder.id);
        }

        // Log payment attempt
        await supabase.from('payment_attempts').insert({
          customer_id: sub.customer_id,
          order_id: refillOrder?.id ?? null,
          stripe_invoice_id: invoice.id,
          stripe_payment_intent_id: invoice.payment_intent as string ?? null,
          amount_pence: invoice.amount_paid,
          status: 'succeeded',
          attempt_number: invoice.attempt_count ?? 1,
        }).select();

        // Reset payment health on subscription
        await supabase.from('subscriptions').update({
          payment_status: 'active',
          consecutive_failures: 0,
          last_payment_at: new Date().toISOString(),
          next_payment_due: new Date(invoice.period_end * 1000).toISOString(),
        }).eq('id', sub.id);

        break;
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        await supabase
          .from('subscriptions')
          .update({ status: 'cancelled' })
          .eq('stripe_subscription_id', sub.id);
        break;
      }

      case 'customer.subscription.paused': {
        const sub = event.data.object as Stripe.Subscription;
        await supabase
          .from('subscriptions')
          .update({ status: 'paused' })
          .eq('stripe_subscription_id', sub.id);
        break;
      }

      case 'customer.subscription.resumed': {
        const sub = event.data.object as Stripe.Subscription;
        await supabase
          .from('subscriptions')
          .update({ status: 'active' })
          .eq('stripe_subscription_id', sub.id);
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const stripe_subscription_id = invoice.subscription as string;

        const { data: sub } = await supabase
          .from('subscriptions')
          .select('id, customer_id, consecutive_failures')
          .eq('stripe_subscription_id', stripe_subscription_id)
          .single();

        if (!sub) break;

        // Fetch failure details from the payment intent
        let failure_code: string | null = null;
        let failure_message: string | null = null;
        if (invoice.payment_intent) {
          try {
            const pi = await stripe.paymentIntents.retrieve(invoice.payment_intent as string);
            failure_code = pi.last_payment_error?.decline_code ?? pi.last_payment_error?.code ?? null;
            failure_message = pi.last_payment_error?.message ?? null;
          } catch { /* non-critical */ }
        }

        const attemptNumber = invoice.attempt_count ?? 1;
        const newFailures = (sub.consecutive_failures ?? 0) + 1;

        // Log the failed attempt — upsert to survive webhook replays
        await supabase.from('payment_attempts').upsert({
          customer_id: sub.customer_id,
          stripe_invoice_id: invoice.id,
          stripe_payment_intent_id: invoice.payment_intent as string ?? null,
          amount_pence: invoice.amount_due,
          status: 'failed',
          attempt_number: attemptNumber,
          failure_code,
          failure_message,
        }, { onConflict: 'stripe_invoice_id,attempt_number' });

        const paymentStatus = newFailures >= 4 ? 'unpaid' : 'past_due';
        await supabase.from('subscriptions').update({
          payment_status: paymentStatus,
          consecutive_failures: newFailures,
        }).eq('id', sub.id);

        // All retries exhausted — escalate to payment_issues
        if (newFailures >= 4) {
          const { data: existingIssue } = await supabase
            .from('payment_issues')
            .select('id')
            .eq('stripe_invoice_id', invoice.id)
            .eq('issue_type', 'all_retries_failed')
            .maybeSingle();

          if (!existingIssue) {
            await supabase.from('payment_issues').insert({
              customer_id: sub.customer_id,
              stripe_invoice_id: invoice.id,
              issue_type: 'all_retries_failed',
              total_attempts: attemptNumber,
              last_failure_code: failure_code,
            });
          }
        }

        break;
      }

      case 'invoice.payment_action_required': {
        // 3DS/SCA required (common with UK cards) — same treatment as failed until customer authenticates
        const invoice = event.data.object as Stripe.Invoice;
        await supabase
          .from('subscriptions')
          .update({ status: 'past_due' })
          .eq('stripe_subscription_id', invoice.subscription as string);
        break;
      }

      case 'customer.subscription.updated': {
        // Kit upgrade/downgrade or any subscription change — keep kit_id in sync
        const sub = event.data.object as Stripe.Subscription;
        const kit_id = sub.metadata?.kit_id;
        const update: Record<string, string> = { status: sub.status };
        if (kit_id) update.kit_id = kit_id;
        await supabase
          .from('subscriptions')
          .update(update)
          .eq('stripe_subscription_id', sub.id);
        break;
      }

      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute;
        const disputePiId = dispute.payment_intent as string;

        await supabase
          .from('orders')
          .update({ status: 'disputed' })
          .eq('stripe_payment_id', disputePiId);

        // Look up customer via order
        const { data: disputeOrder } = await supabase
          .from('orders')
          .select('customer_id')
          .eq('stripe_payment_id', disputePiId)
          .maybeSingle();

        if (disputeOrder?.customer_id) {
          const { data: existingDispute } = await supabase
            .from('payment_issues')
            .select('id')
            .eq('stripe_invoice_id', disputePiId)
            .eq('issue_type', 'disputed')
            .maybeSingle();

          if (!existingDispute) {
            await supabase.from('payment_issues').insert({
              customer_id: disputeOrder.customer_id,
              stripe_invoice_id: disputePiId,
              issue_type: 'disputed',
              total_attempts: 1,
              last_failure_code: dispute.reason,
            });
          }
        }

        await logEvent(supabase, event.id, event.type, disputeOrder?.customer_id ?? null, {
          dispute_id: dispute.id, reason: dispute.reason, amount_pence: dispute.amount,
        });
        break;
      }

      // ── Behavioural events ──────────────────────────────────────

      case 'payment_intent.payment_failed': {
        // Card declined — capture the decline reason on the lead
        const intent = event.data.object as Stripe.PaymentIntent;
        const decline_reason =
          intent.last_payment_error?.decline_code ??
          intent.last_payment_error?.code ??
          'unknown';
        await supabase.from('leads')
          .update({
            checkout_status: 'payment_failed',
            decline_reason,
            updated_at: new Date().toISOString(),
          })
          .eq('stripe_customer_id', intent.customer as string)
          .eq('checkout_status', 'initiated');
        break;
      }

      case 'checkout.session.async_payment_failed': {
        const session=event.data.object as Stripe.Checkout.Session;
        if(session.metadata?.stock_reservation==='v1') {
          const current=await stripe.checkout.sessions.retrieve(session.id);
          if(current.payment_status!=='paid') {
            const {error}=await supabase.rpc('settle_checkout_reservation',{p_resource_id:session.id,p_outcome:'released'});
            if(error) throw new Error('async_failed_reservation_release_failed');
          }
        }
        break;
      }

      case 'checkout.session.expired': {
        // High-intent abandonment — went to Stripe, didn't complete
        const session = event.data.object as Stripe.Checkout.Session;
        await supabase.from('leads')
          .update({ checkout_status: 'expired', updated_at: new Date().toISOString() })
          .eq('stripe_session_id', session.id);
        await logEvent(supabase, event.id, event.type, null, {
          kit_id: session.metadata?.kit_id,
          email: session.customer_details?.email ?? session.customer_email,
        });
        break;
      }

      case 'billing_portal.session.created': {
        // Customer opened billing portal — potential churn signal
        const portal = event.data.object as { customer: string; return_url?: string };
        const { data: customer } = await supabase
          .from('customers')
          .select('id')
          .eq('stripe_customer_id', portal.customer)
          .single();
        await logEvent(supabase, event.id, event.type, customer?.id ?? null, {
          stripe_customer_id: portal.customer,
        });
        break;
      }

      case 'payment_method.attached': {
        // Customer added / updated card — often recovering from past_due
        const pm = event.data.object as Stripe.PaymentMethod;
        const { data: customer } = await supabase
          .from('customers')
          .select('id')
          .eq('stripe_customer_id', pm.customer as string)
          .single();
        // Restore active status if they were past_due
        if (customer) {
          await supabase
            .from('subscriptions')
            .update({ status: 'active' })
            .eq('customer_id', customer.id)
            .eq('status', 'past_due');
        }
        await logEvent(supabase, event.id, event.type, customer?.id ?? null, {
          card_brand: pm.card?.brand, card_last4: pm.card?.last4,
        });
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        // Guard against a null payment_intent: matching orders by IS NULL could
        // mass-update unrelated NULL-keyed rows and mis-restock kit inventory.
        if (!charge.payment_intent) break;
        const isFullRefund = charge.amount_refunded === charge.amount;
        if(isFullRefund) {
          const basketMode = basketPaymentMode();
          if (basketMode && (basketMode === 'live') === charge.livemode) {
            const {data:basket,error:basketError}=await supabase.from('product_basket_checkouts')
              .select('id,state').eq('payment_id',charge.payment_intent as string).maybeSingle();
            if (basketError) throw new Error('basket_refund_lookup_failed');
            if (basket) {
              const {error:refundError}=await supabase.from('checkout_full_refunds')
                .upsert({payment_id:charge.payment_intent as string},{onConflict:'payment_id',ignoreDuplicates:true});
              if (refundError) throw new Error('basket_refund_record_failed');
              const {error:settleError}=await supabase.rpc('refund_product_basket',{
                p_id:basket.id,p_payment_id:charge.payment_intent as string,
              });
              if (settleError) throw new Error('basket_refund_restore_failed');
              break;
            }
          }
          const {error}=await supabase.rpc('record_checkout_full_refund',{p_payment_id:charge.payment_intent as string});
          if(error) throw new Error('full_refund_record_failed');
        }
        const {data:refundedOrder}=await supabase.from('orders').select('id').eq('stripe_payment_id',charge.payment_intent as string).maybeSingle();

        await logEvent(supabase, event.id, event.type, null, {
          amount_refunded_pence: charge.amount_refunded,
          amount_pence: charge.amount,
          full_refund: isFullRefund,
          order_id: refundedOrder?.id ?? null,
          reason: charge.refunds?.data[0]?.reason,
        });
        break;
      }

      case 'invoice.upcoming': {
        // 7 days before renewal — useful for pre-shipment comms and loyalty prompts
        const invoice = event.data.object as Stripe.Invoice;
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('id, customer_id, months_active, kit_id')
          .eq('stripe_subscription_id', invoice.subscription as string)
          .single();
        await logEvent(supabase, event.id, event.type, sub?.customer_id ?? null, {
          subscription_id: sub?.id,
          months_active: sub?.months_active,
          kit_id: sub?.kit_id,
          next_box_number: (sub?.months_active ?? 0) + 1,
          amount_pence: invoice.amount_due,
        });
        break;
      }

      case 'customer.updated': {
        // Address or email changed — keep shipping details in sync
        const cust = event.data.object as Stripe.Customer;
        const update: Record<string, string | null> = {};
        if (typeof cust.email === 'string') update.email = cust.email;
        if (cust.name) {
          const parts = cust.name.trim().split(' ');
          update.first_name = parts[0];
          update.last_name  = parts.slice(1).join(' ') || null;
        }
        if (Object.keys(update).length > 0) {
          await supabase.from('customers').update(update).eq('stripe_customer_id', cust.id);
        }
        await logEvent(supabase, event.id, event.type, null, { stripe_customer_id: cust.id });
        break;
      }

      case 'charge.dispute.funds_withdrawn':
      case 'charge.dispute.closed': {
        const dispute = event.data.object as Stripe.Dispute;
        await logEvent(supabase, event.id, event.type, null, {
          dispute_id: dispute.id,
          status: dispute.status,
          outcome: (dispute as Record<string, unknown>).outcome ?? null,
        });
        break;
      }
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });

  } catch (err) {
    console.error(err);
    return new Response(`Handler error: ${(err instanceof Error ? err.message : String(err))}`, { status: 500 });
  }
});
