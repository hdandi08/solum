import { capture, fbInitiateCheckout, getMetaIds, getPostHogDistinctId, getTikTokIds, ttqAddPaymentInfo, ttqInitiateCheckout } from '../lib/analytics.js';
import { liveBasketCheckout } from '../lib/routeLoaders.js';
import { checkoutPaymentReference } from '../lib/purchaseConfirmation.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { stripePromise } from '../lib/stripe.js';
import { basketAttemptFingerprint, basketPaymentRequest, readBasketAttempt, saveBasketAttempt, verifyBasketQuote } from '../lib/productBasketPayment.js';
import { expressCheckoutElementOptions, expressElementsOptions, expressWalletAvailability, notifyExpressPaymentFailed } from '../lib/expressCheckout.js';
import { ExpressCheckoutConsent, ExpressCheckoutIntro } from './ExpressCheckoutInfo.jsx';
import { formatBasketMoney } from './ProductBasketPreview.jsx';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import { checkoutContactError, checkoutDeliveryError } from '../lib/checkoutContactValidation.js';
import { RETRY_PAYMENT_MESSAGE, RETRY_WALLET_MESSAGE, stripeDeclineCode, stripePaymentErrorMessage } from '../lib/stripePaymentError.js';

const appearance = { theme: 'night', variables: { colorPrimary: '#4A8FC7', colorBackground: '#181C24', colorText: '#F0ECE2' } };

export function ProductBasketPayments(props) {
  return (
    <Elements stripe={stripePromise} options={expressElementsOptions({ amountPence: props.order.totalPence, appearance })}>
      <BasketPaymentForm {...props} />
    </Elements>
  );
}

function BasketPaymentForm({ order, promo, deliveryDetails, basketHref, shopHref, renderDetails, renderSummary, renderPromo, offerUnresolved }) {
  const stripe = useStripe();
  const elements = useElements();
  const navigate = useNavigate();
  const { setCheckoutGuard } = useMetaPromo();
  const [previousAttempt] = useState(readBasketAttempt);
  const attempt = useRef(previousAttempt);
  const submitting = useRef(false);
  const firstContact = useRef(false);
  const trackedPayment = useRef(null);
  const formStart = useRef(null);
  const cardPayment = useRef(null);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState(null);

  const releaseAttempt = useCallback(async () => {
    if (!attempt.current) return;
    const result = await basketPaymentRequest({ action: 'release', request_id: attempt.current.id });
    if (result.state === 'paid') {
      navigate(`/buy?from=basket&payment=${attempt.current.id}`);
      return false;
    }
    if (result.state === 'held') throw Object.assign(Error('Your previous payment is still being checked. Please try again shortly.'), { code: 'payment_processing' });
    attempt.current = null;
    saveBasketAttempt(null);
    return true;
  }, [navigate]);

  const checkoutBusy = busy || walletOpen;
  useEffect(() => setCheckoutGuard({
    suppressed: checkoutBusy,
    beforeApply: async () => {
      if (submitting.current || walletOpen) throw Error('Finish your current checkout step before changing your offer.');
      if (!attempt.current) return;
      submitting.current = true;
      try {
        if (await releaseAttempt() === false) throw Error('Your previous payment is already confirmed.');
      } finally {
        submitting.current = false;
      }
    },
  }), [checkoutBusy, releaseAttempt, setCheckoutGuard, walletOpen]);

  function validateBuyer(buyer, walletEvent) {
    const invalid = checkoutContactError(buyer) || checkoutDeliveryError(buyer);
    if (!invalid) return true;
    capture('checkout_validation_failed', {
      checkout_flow: 'product_basket', source: 'basket',
      method: walletEvent ? 'express' : 'standard', reason: invalid.reason,
    });
    if (walletEvent) {
      const message = `${invalid.message} Check your wallet details or pay by card.`;
      notifyExpressPaymentFailed(walletEvent, message);
      setError(message);
      setWalletOpen(false);
    } else {
      setFieldError(invalid);
    }
    return false;
  }

  async function pay(buyer, walletEvent) {
    if (!stripe || !elements || submitting.current) return;
    if (offerUnresolved) {
      const message = 'Check or remove your offer before paying.';
      notifyExpressPaymentFailed(walletEvent, message);
      setError(message);
      setWalletOpen(false);
      return;
    }
    const method = walletEvent ? 'express' : 'standard';
    const fallbackMessage = walletEvent ? RETRY_WALLET_MESSAGE : RETRY_PAYMENT_MESSAGE;
    const context = { checkout_flow: 'product_basket', source: 'basket', method };
    setError('');
    setFieldError(null);
    if (!validateBuyer(buyer, walletEvent)) return;
    submitting.current = true;
    setBusy(true);
    let stage = 'payment_validation';
    let ref;
    function showStripeError(stripeError) {
      const message = stripePaymentErrorMessage(elements, stripeError, { focusCard: !walletEvent, fallbackMessage });
      setError(message);
      notifyExpressPaymentFailed(walletEvent, message);
      capture('checkout_error', { ...context, ref, stage, code: stripeError.code, type: stripeError.type, decline_code: stripeDeclineCode(stripeError) });
    }
    try {
      const { error: submitError } = await elements.submit();
      if (submitError) { showStripeError(submitError); return; }
      stage = 'basket_payment';
      const body = {
        items: order.items.map(({ id, quantity }) => ({ id, quantity })),
        buyer,
        ...(promo?.valid ? { promo_code: promo.code } : {}),
      };
      const key = await basketAttemptFingerprint(body);
      if (attempt.current?.key !== key) {
        if (await releaseAttempt() === false) return;
        attempt.current = { id: crypto.randomUUID(), key };
        saveBasketAttempt(attempt.current);
      }
      const id = attempt.current.id;
      const analyticsId = getPostHogDistinctId();
      const intent = await basketPaymentRequest({
        action: 'start', request_id: id, ...body, ...getMetaIds(), ...getTikTokIds(),
        ...(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(analyticsId ?? '') && { analytics_id: analyticsId }),
      });
      verifyBasketQuote(order, intent.quote);
      const resultPath = `/buy?from=basket&payment=${id}`;
      if (intent.state === 'paid') { navigate(resultPath, { replace: true }); return; }
      if (intent.livemode !== liveBasketCheckout || intent.state !== 'held' || !intent.client_secret) {
        attempt.current = null;
        saveBasketAttempt(null);
        throw Object.assign(Error('The payment session has expired. Please try again.'), { code: 'reservation_expired' });
      }
      ref = checkoutPaymentReference(intent.client_secret);
      if (ref && trackedPayment.current !== ref) {
        trackedPayment.current = ref;
        const quote = intent.quote;
        const discountBasis = (quote.subtotal_pence - quote.discount_pence) / quote.subtotal_pence;
        const items = quote.items.map(item => ({
          ...item,
          unit_amount_pence: Math.round(item.unit_amount_pence * discountBasis),
        }));
        const value = (quote.subtotal_pence - quote.discount_pence) / 100;
        const walletType = walletEvent?.expressPaymentType;
        capture('checkout_initiated', {
          ...context, ref, $insert_id: `basket-checkout-${ref}`,
          items, total_quantity: order.quantity, price: quote.amount_pence / 100,
          postage_pence: quote.postage_pence, currency: 'GBP',
          ...(walletType && { wallet: walletType }),
        });
        fbInitiateCheckout(null, value, {}, items, ref);
        ttqInitiateCheckout(null, 'SOLUM basket', value, items);
        ttqAddPaymentInfo(null, 'SOLUM basket', value, items);
      }
      stage = 'confirm';
      const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: intent.client_secret,
        confirmParams: { return_url: new URL(resultPath, window.location.origin).href },
        redirect: 'if_required',
      });
      if (confirmError) { showStripeError(confirmError); return; }
      if (!['succeeded', 'processing'].includes(paymentIntent?.status)) throw Error('Payment could not be confirmed. Please try again.');
      navigate(resultPath, { replace: true });
    } catch (cause) {
      if (['invalid_basket', 'basket_stock_unavailable', 'reservation_expired', 'basket_delivery_invalid', 'promo_unavailable'].includes(cause.code)) {
        attempt.current = null;
        saveBasketAttempt(null);
      }
      capture('checkout_error', { ...context, ref, stage, code: cause.code ?? 'payment_exception' });
      const message = stage === 'basket_payment' && cause.code ? cause.message : fallbackMessage;
      notifyExpressPaymentFailed(walletEvent, message);
      setError(message);
    } finally {
      submitting.current = false;
      setBusy(false);
      setWalletOpen(false);
    }
  }

  function confirmWallet(event) {
    const address = event.shippingAddress?.address;
    const [first_name, ...rest] = String(event.shippingAddress?.name || event.billingDetails?.name || '').trim().split(/\s+/);
    void pay({
      email: event.billingDetails?.email,
      first_name, last_name: rest.join(' '), phone: event.billingDetails?.phone,
      line1: address?.line1, line2: address?.line2, city: address?.city, county: address?.state,
      postcode: address?.postal_code, country: address?.country || 'GB',
    }, event);
  }

  async function leaveCheckout(event, destination) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (submitting.current || walletOpen) return;
    try {
      if (await releaseAttempt() !== false) navigate(destination);
    } catch (cause) {
      setError(cause.message);
    }
  }

  const ship = {
    id: 'uk-delivery',
    displayName: order.deliveryPence ? 'UK postage and packing' : 'Free UK delivery',
    amount: order.deliveryPence,
  };

  function focusCard() {
    formStart.current?.scrollIntoView({ block: 'start' });
    formStart.current?.querySelector('input')?.focus({ preventScroll: true });
  }

  return (
    <main className="co-page">
      <div className="co-left">
        <div className="co-mobile-header co-buy-inline-summary basket-mobile-summary">
          <div className="co-mobile-header-body">
            {renderSummary(true, checkoutBusy, event => leaveCheckout(event, basketHref))}
          </div>
        </div>
        <Link className="co-back-btn co-continue-shopping" to={shopHref} aria-disabled={checkoutBusy} onClick={event => leaveCheckout(event, shopHref)}>← Continue shopping</Link>
        {renderPromo(checkoutBusy)}
        {!card && <div className="by-express-wrap" data-testid="express-checkout">
          <div className="by-card-choice">
            <button type="button" onClick={focusCard}>Pay by card</button>
          </div>
          <ExpressCheckoutIntro />
          <ExpressCheckoutElement
            options={{ ...expressCheckoutElementOptions(), shippingRates: [ship] }}
            onReady={({ availablePaymentMethods }) => setWallet(expressWalletAvailability(availablePaymentMethods).available)}
            onLoadError={() => setWallet(false)}
            onClick={event => {
              setWalletOpen(true);
              event.resolve({ lineItems: [{ name: 'SOLUM products', amount: order.subtotalPence - order.discountPence }] });
            }}
            onCancel={() => setWalletOpen(false)}
            onConfirm={confirmWallet}
          />
          {wallet && <ExpressCheckoutConsent />}
        </div>}
        <form ref={formStart} noValidate onFocus={event => {
          if (firstContact.current || !event.target.matches('input')) return;
          firstContact.current = true;
          capture('checkout_form_started', { checkout_flow: 'product_basket', source: 'basket', method: 'standard' });
        }} className="by-card-form" aria-labelledby="card-contact-heading" data-testid="details-form" onSubmit={event => {
          event.preventDefault();
          if (card) {
            void pay({ ...deliveryDetails, country: 'GB' });
          } else {
            setFieldError(null);
            setError('');
            if (!validateBuyer(deliveryDetails)) return;
            capture('checkout_details_submitted', { checkout_flow: 'product_basket', source: 'basket', total_quantity: order.quantity });
            setCard(true);
            requestAnimationFrame(() => cardPayment.current?.scrollIntoView({ block: 'start' }));
          }
        }}>
          {renderDetails(fieldError, () => setFieldError(null))}
          {card && <div ref={cardPayment} className="basket-card-payment">
            <h2 className="co-step-heading">Payment</h2>
            <button type="button" className="co-back-btn" disabled={busy} onClick={() => setCard(false)}>← Back to express checkout</button>
            <PaymentElement
              options={{
                layout: 'tabs',
                paymentMethodOrder: ['card'],
                wallets: { applePay: 'never', googlePay: 'never' },
                defaultValues: { billingDetails: {
                  email: deliveryDetails.email,
                  name: [deliveryDetails.first_name, deliveryDetails.last_name].filter(Boolean).join(' '),
                  address: { country: 'GB', postal_code: deliveryDetails.postcode },
                } },
              }}
              onChange={({ complete }) => { if (complete) setError(''); }}
              onLoadError={() => setError('Could not load the payment form. Refresh the page and try again.')}
            />
          </div>}
          {error && <div className="co-error" role="alert" data-testid="form-error">{error}</div>}
          <button type="submit" className="co-submit" disabled={checkoutBusy || offerUnresolved || (card && (!stripe || !elements))} data-testid="continue-btn">
            {busy ? 'Preparing payment…' : card ? `Pay ${formatBasketMoney(order.totalPence)}` : 'Continue to payment'}
          </button>
        </form>
      </div>
      <aside className="co-right buy-order-summary" aria-label="Order summary">
        {renderSummary(false, checkoutBusy, event => leaveCheckout(event, basketHref))}
      </aside>
    </main>
  );
}
