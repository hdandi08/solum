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
