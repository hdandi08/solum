import { liveBasketCheckout } from '../lib/routeLoaders.js';
import { capture, fbPurchase, ttqCompletePayment } from '../lib/analytics.js';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import CheckoutNav from '../components/CheckoutNav.jsx';
import { formatBasketMoney, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import { basketPaymentRequest, readBasketAttempt, saveBasketAttempt } from '../lib/productBasketPayment.js';
import { basketBuyHref } from '../lib/productBasket.js';

export default function ProductBasketReceipt({ id }) {
  const [result, setResult] = useState(null);
  const { clearPurchasedBasket } = useProductBasketPreview();
  const { search } = useLocation();

  useEffect(() => {
    let stopped = false;
    let timer;
    let checks = 0;
    async function check() {
      try {
        const payment = await basketPaymentRequest({ action: 'status', request_id: id });
        if (stopped) return;
        if (payment.state === 'paid' && readBasketAttempt()?.id === id) {
          saveBasketAttempt(null);
          if (liveBasketCheckout && payment.payment_reference) {
            const quote = payment.quote;
            const discount = (quote.subtotal_pence - quote.discount_pence) / quote.subtotal_pence;
            const items = quote.items.map(item => ({ ...item, unit_amount_pence: Math.round(item.unit_amount_pence * discount) }));
            fbPurchase(null, quote.amount_pence / 100, payment.payment_reference, items);
            ttqCompletePayment(null, 'SOLUM basket', quote.amount_pence / 100, payment.payment_reference, items);
          } else if (!liveBasketCheckout) capture('checkout_test_purchase', {
            checkout_flow: 'product_basket',
            source: 'basket',
            test_mode: true,
            order_id: payment.order_id,
            items: payment.quote.items,
            revenue_pence: payment.quote.amount_pence,
            currency: 'GBP',
            $insert_id: `basket-test-purchase-${payment.order_id}`,
          });
          clearPurchasedBasket(payment.quote.items);
        }
        setResult(payment);
        if (payment.state === 'held' && ++checks < 8) timer = setTimeout(check, 1500);
      } catch {
        if (!stopped) setResult({ state: 'unavailable' });
      }
    }
    void check();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id]);

  const paid = result?.state === 'paid';
  return (
    <>
      <CheckoutNav />
      <main className="product-basket-page">
        <h1>{paid ? 'Order confirmed' : 'Order status'}</h1>
        {paid ? (
          <>
            <p>Order {result.order_id.slice(-8).toUpperCase()} · {formatBasketMoney(result.quote.amount_pence)}</p>
            <ul className="product-basket-lines">{result.quote.items.map(item => <li key={item.id}>{item.name} × {item.quantity}</li>)}</ul>
            <Link to="/">Return to the homepage</Link>
          </>
        ) : (
          <>
            <p role="status">{!result ? 'Checking your payment…' : result.state === 'held' ? 'Payment has not been confirmed yet.' : 'Payment could not be confirmed.'}</p>
            {result?.state === 'released' && <Link to={basketBuyHref(search)}>Return to checkout</Link>}
          </>
        )}
      </main>
    </>
  );
}
