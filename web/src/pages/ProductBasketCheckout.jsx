import { useEffect, useRef } from 'react';
import { capture } from '../lib/analytics.js';
import { Link, Navigate, useLocation } from 'react-router-dom';
import CheckoutContactFields from '../components/CheckoutContactFields.jsx';
import KitPresentationBox from '../components/KitPresentationBox.jsx';
import CheckoutNav from '../components/CheckoutNav.jsx';
import { BundleContents, ProductBasketTotals, formatBasketMoney as money, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import { PRODUCT_BY_NUMBER } from '../data/products.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import { basketBuyHref } from '../lib/productBasket.js';
import { ProductBasketPayments } from '../components/ProductBasketPayments.jsx';
import { deliveryService } from '../lib/deliveryService.js';
import './checkout/checkout.css';

export default function ProductBasketCheckout() {
  const { order, deliveryDetails, setDeliveryDetails } = useProductBasketPreview();
  const { promo, canEnterCode, reopen, remove, sharedOffer, retryOffer, error } = useMetaPromo();
  const { search } = useLocation();
  const basketHref = basketBuyHref(search, { edit: true });
  useStorefrontScroll();
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current || !order.quantity) return;
    viewed.current = true;
    capture('buy_page_viewed', {
      checkout_flow: 'product_basket',
      source: 'basket',
      total_quantity: order.quantity,
    });
  }, [order.quantity]);

  if (!order.items.length) return <Navigate to={basketHref} replace />;

  function updateField(id) {
    return event => {
      const value = event.target.value;
      setDeliveryDetails(current => ({ ...current, [id]: value }));
    };
  }

  const delivery = order.deliveryPence ? money(order.deliveryPence) : 'Free';
  return (
    <>
      <CheckoutNav />
      <ProductBasketPayments
        key={JSON.stringify(order.items.map(item => [item.id, item.quantity]))}
        basketHref={basketHref} shopHref={guidedDestination('/buy', search)} order={order} promo={promo} deliveryDetails={deliveryDetails}
        offerUnresolved={Boolean(sharedOffer && !promo?.valid)}
        renderPromo={busy => (canEnterCode || sharedOffer || order.discountPence > 0) && <div className="meta-promo-inline">
          {order.discountPence > 0 && <strong>{promo.discount_percent}% saving applied</strong>}
          {sharedOffer?.pending && <p role="status">Checking your offer…</p>}
          {sharedOffer && !sharedOffer.pending && !promo?.valid && <p role="status">{sharedOffer.retryable ? 'We couldn’t verify your offer right now.' : 'This offer is unavailable.'}</p>}
          <div className="meta-promo-inline-actions">
            {canEnterCode && <button type="button" disabled={busy} onClick={() => reopen({ useCode: true })}>Add discount code</button>}
            {sharedOffer?.retryable && <button type="button" disabled={busy} onClick={retryOffer}>Try offer again</button>}
            {(order.discountPence > 0 || (sharedOffer && !sharedOffer.pending)) && <button type="button" disabled={busy} onClick={remove}>Remove offer</button>}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>}
        renderSummary={(mobile, busy, onEdit) => <div className="product-checkout-summary">
          <header className="basket-checkout-summary-title">
            <h2 className="co-step-heading">Your order</h2>
            <Link className="kit-order-link" aria-disabled={busy} to={basketHref} onClick={onEdit}>Edit basket</Link>
          </header>
          <details open={!mobile} className="basket-checkout-lines">
            <summary>{order.quantity} {order.quantity === 1 ? 'item' : 'items'} · {money(order.totalPence)}</summary>
            <ul className="product-basket-lines">
              {order.items.map(item => {
                const name = item.name ?? PRODUCT_BY_NUMBER[item.numbers[0]].name;
                return <li key={item.id}>
                  <div className="product-basket-item">
                    {name} × {item.quantity}
                    {item.numbers.length > 1 && <details className="product-basket-included">
                      <summary>What's included · {item.numbers.length} items</summary>
                      <BundleContents name={name} numbers={item.numbers} />
                    </details>}
                  </div>
                  <strong>{money(item.lineAmountPence)}</strong>
                </li>;
              })}
            </ul>
          </details>
          {order.items.some(item => item.isKit) && <KitPresentationBox />}
          <ProductBasketTotals order={order} promo={promo} />
        </div>}
        renderDetails={(fieldError, clearFieldError) => <>
          <CheckoutContactFields form={deliveryDetails} onChange={updateField} error={fieldError} onClearError={clearFieldError} />
          <div className="co-ship-strip">
            <span className="co-ship-strip-icon" aria-hidden="true">📦</span>
            <div className="co-ship-strip-text">
              <span className="co-ship-strip-main">UK delivery</span>
              <span className="co-ship-strip-sub">{deliveryService} · {delivery}</span>
            </div>
          </div>
        </>}
      />
    </>
  );
}
