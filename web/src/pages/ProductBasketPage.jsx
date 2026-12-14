import { Link, useLocation } from 'react-router-dom';
import Nav from '../components/Nav.jsx';
import { BundleContents, formatBasketMoney as money, ProductBasketTotals, ProductBundleCard, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import { PRODUCT_BY_NUMBER, SHOWER_SIGNATURE_SCENT } from '../data/products.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { basketBuyHref, bundlePackaging, canAddBasketItem, FREE_PRODUCT_DELIVERY_PENCE, PRODUCT_POSTAGE_PENCE } from '../lib/productBasket.js';

export default function ProductBasketPage() {
  const { basket, order, changeQuantity } = useProductBasketPreview();
  const { promo, canEnterCode, reopen, remove, sharedOffer, retryOffer, error } = useMetaPromo();
  const { search } = useLocation();
  const empty = order.items.length === 0;
  const checkoutHref = basketBuyHref(search);
  useStorefrontScroll();

  return (
    <>
      <Nav />
      <main className="product-basket-page">
        <header>
          <h1>Your basket</h1>
        </header>
        {empty ? (
          <div className="product-basket-empty">
            <p>Your basket is empty.</p>
            <ProductBundleCard id="starter" />
          </div>
        ) : (
          <>
            <ul className="product-basket-lines">
              {order.items.map(item => {
                const product = PRODUCT_BY_NUMBER[item.numbers[0]];
                const name = item.name ?? product.name;
                const image = item.image ?? (item.numbers.length === 1 ? product.media.still : null);
                const itemDetails = [product.signatureScent, product.size].filter(Boolean).join(' · ');
                return (
                  <li className="product-basket-line" key={item.id}>
                    <div className="product-basket-line-main">
                      {image && <img src={image} alt="" width="64" height="80" />}
                      <div className="product-basket-item">
                        <h2>{name}</h2>
                        {item.bundleLabel && <p>{bundlePackaging}</p>}
                        {item.isKit && <p>Includes the SOLUM presentation box</p>}
                        {item.numbers.length > 1
                          ? <p>{SHOWER_SIGNATURE_SCENT} in the wash and lotion.</p>
                          : itemDetails && <p>{itemDetails}</p>}
                        <span>{money(item.unitAmountPence)} each</span>
                        <div className="product-basket-quantity" role="group" aria-label={`Quantity for ${name}`}>
                          <button type="button" aria-label={`Remove one ${name}`} onClick={() => changeQuantity(item.id, -1)}>−</button>
                          <output aria-label={`${name} quantity`}>{item.quantity}</output>
                          <button type="button" aria-label={`Add one ${name}`} disabled={!canAddBasketItem(basket, item.id)} onClick={() => changeQuantity(item.id, 1)}>+</button>
                        </div>
                      </div>
                      <strong>{money(item.lineAmountPence)}</strong>
                    </div>
                    {item.bundleLabel && (
                      <div className="product-basket-included">
                        <p>{item.numbers.length} items included</p>
                        <BundleContents name={name} numbers={item.numbers} />
                      </div>
                    )}
                    {item.isKit && (
                      <details className="product-basket-included">
                        <summary>What's included in {name} · {item.numbers.length} items</summary>
                        <BundleContents name={name} numbers={item.numbers} />
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="product-basket-offer">
              {canEnterCode && <button type="button" onClick={() => reopen({ useCode: true })}>Add a discount code</button>}
              {order.discountPence > 0 && <button type="button" onClick={remove}>Remove discount</button>}
              {sharedOffer?.pending && <p role="status">Checking your discount code…</p>}
              {sharedOffer?.retryable && <button type="button" onClick={retryOffer}>Check discount code again</button>}
              {error && <p role="alert">{error}</p>}
            </div>
            <ProductBasketTotals order={order} promo={promo} />
            <p>Free UK delivery on orders of {money(FREE_PRODUCT_DELIVERY_PENCE)} or more before discounts. Otherwise, postage and packing is {money(PRODUCT_POSTAGE_PENCE)}.</p>
            <Link className="product-basket-continue product-basket-checkout" to={checkoutHref} state={BUY_FROM_SITE}>Continue to checkout</Link>
          </>
        )}
        <Link className="product-basket-continue" to={guidedDestination('/buy', search)}>{empty ? 'Shop kits and bundles' : 'Continue shopping'}</Link>
      </main>
    </>
  );
}
