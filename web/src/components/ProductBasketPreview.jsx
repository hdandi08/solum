import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PRODUCT_BY_NUMBER, SHOWER_SIGNATURE_SCENT } from '../data/products.js';
import { productLeadPhoto } from '../data/productPhotography.js';
import { BUNDLE_STARTING_PRICE_PENCE, basketBuyHref, bundlePackaging, canAddBasketItem, FREE_PRODUCT_DELIVERY_PENCE, normalizeProductBasket, productBasketTotals, PRODUCT_BUNDLES, PRODUCT_OFFERS } from '../lib/productBasket.js';
import { capture, fbAddToCart, ttqAddToCart } from '../lib/analytics.js';
import { isOfferPercent } from '../lib/kitOrder.js';
import PriceComparison from './PriceComparison.jsx';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import './ProductBasketPreview.css';

const storageKey = 'solum.product-basket-preview.v1';
const BasketContext = createContext(null);

function readBasket() {
  try {
    return normalizeProductBasket(JSON.parse(window.localStorage.getItem(storageKey)));
  } catch {
    return {};
  }
}

function trackBasketChange(id, change, promo) {
  const offer = PRODUCT_OFFERS[id];
  const name = offer.name ?? PRODUCT_BY_NUMBER[id].name;
  const discount = promo?.valid && isOfferPercent(promo.discount_percent) ? promo.discount_percent : 0;
  const quantity = Math.abs(change);
  const value = Math.round(offer.unitAmountPence * (100 - discount) / 100) * quantity / 100;
  capture(change > 0 ? 'add_to_cart' : 'remove_from_cart', {
    checkout_flow: 'product_basket',
    item_id: id,
    item_name: name,
    ...(offer.isKit && { kit_id: id, kit_name: name }),
    quantity,
    value,
    currency: 'GBP',
  });
  if (change > 0) {
    fbAddToCart(id, name, value, quantity);
    ttqAddToCart(id, name, value);
  }
}

export function ProductBasketProvider({ children }) {
  const [basket, setBasket] = useState(readBasket);
  const currentBasket = useRef(basket);
  const [deliveryDetails, setDeliveryDetails] = useState({});
  const { promo } = useMetaPromo();
  const order = productBasketTotals(basket, promo);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(basket));
    } catch {
      // The basket still works in the current tab when browser storage is blocked.
    }
  }, [basket]);

  function updateBasket(next) {
    currentBasket.current = next;
    setBasket(next);
  }

  function changeQuantity(id, delta) {
    const current = currentBasket.current;
    if (!Object.hasOwn(PRODUCT_OFFERS, id) || (delta > 0 && !canAddBasketItem(current, id))) return;
    const next = normalizeProductBasket({ ...current, [id]: (current[id] ?? 0) + delta });
    const change = (next[id] ?? 0) - (current[id] ?? 0);
    if (!change) return;
    updateBasket(next);

    trackBasketChange(id, change, promo);
  }

  function applyBasketRecommendation(expectedBasket, nextBasket) {
    const current = currentBasket.current;
    if (expectedBasket !== current) return false;
    const next = normalizeProductBasket(nextBasket);
    const changes = [...new Set([...Object.keys(current), ...Object.keys(next)])]
      .map(id => [id, (next[id] ?? 0) - (current[id] ?? 0)])
      .filter(([, change]) => change !== 0);
    if (!changes.length) return false;

    updateBasket(next);
    changes.forEach(([id, change]) => trackBasketChange(id, change, promo));
    return true;
  }

  function replaceKitItems(items) {
    updateBasket(normalizeProductBasket({
      ...Object.fromEntries(Object.entries(currentBasket.current).filter(([id]) => !PRODUCT_OFFERS[id].isKit)),
      ...Object.fromEntries(items.map(({ kit_id, quantity }) => [kit_id, quantity])),
    }));
  }

  function clearPurchasedBasket(items) {
    const current = currentBasket.current;
    if (Object.keys(current).length === items.length && items.every(item => current[item.id] === item.quantity)) updateBasket({});
    setDeliveryDetails({});
  }

  return <BasketContext.Provider value={{ basket, order, changeQuantity, applyBasketRecommendation, replaceKitItems, clearPurchasedBasket, deliveryDetails, setDeliveryDetails }}>{children}</BasketContext.Provider>;
}

export function useProductBasketPreview() {
  return useContext(BasketContext);
}

export function formatBasketMoney(pence) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 === 0 ? 0 : 2 }).format(pence / 100);
}

function bundlePrice(unitAmountPence, promo) {
  const regular = formatBasketMoney(unitAmountPence);
  if (!promo?.valid || !isOfferPercent(promo.discount_percent)) return { price: regular };
  return {
    originalPrice: regular,
    price: formatBasketMoney(unitAmountPence - Math.round(unitAmountPence * promo.discount_percent / 100)),
  };
}

export function ShopStartingPrice() {
  const { promo } = useMetaPromo();
  return <strong>Bundles and kits from <PriceComparison {...bundlePrice(BUNDLE_STARTING_PRICE_PENCE, promo)} /></strong>;
}

export function ProductBasketLink() {
  const preview = useProductBasketPreview();
  const { search } = useLocation();
  if (!preview) return null;
  return (
    <Link className="nav-product-basket" to={basketBuyHref(search, { edit: true })} state={BUY_FROM_SITE} aria-label={`Basket (${preview.order.quantity})`}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 10h18l-2 10H5L3 10ZM2 10h20M7 10l3-6m7 6-3-6M9 13l1 4m5-4-1 4" />
      </svg>
      <span className="nav-product-basket-count" aria-hidden="true">{preview.order.quantity}</span>
    </Link>
  );
}

export function BasketCheckoutLink({ href, children, className }) {
  const { basket } = useProductBasketPreview();
  const navigate = useNavigate();
  return <a className={className} href={href} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(basket));
    } catch {
      // Keep the in-memory basket usable when browser storage is blocked.
      event.preventDefault();
      navigate(href, { state: BUY_FROM_SITE });
    }
  }}>{children}</a>;
}

export function ProductBasketTotals({ order, promo }) {
  return (
    <dl className="product-basket-totals">
      <div><dt>Subtotal</dt><dd>{formatBasketMoney(order.subtotalPence)}</dd></div>
      {order.discountPence > 0 && <div><dt>{promo.discount_percent}% product discount</dt><dd>−{formatBasketMoney(order.discountPence)}</dd></div>}
      <div><dt>Postage and packing</dt><dd>{order.deliveryPence ? formatBasketMoney(order.deliveryPence) : 'Free'}</dd></div>
      <div><dt>Total</dt><dd>{formatBasketMoney(order.totalPence)}</dd></div>
    </dl>
  );
}

export function AddProductToBasket({ id, showPrice = true, productName }) {
  const preview = useProductBasketPreview();
  const { search } = useLocation();
  const offer = PRODUCT_OFFERS[id];
  if (!preview || !offer || !Object.hasOwn(PRODUCT_OFFERS, id)) return null;
  const quantity = preview.basket[id] ?? 0;
  const itemName = productName ?? offer.name;
  const action = 'Add to basket';
  const buttonLabel = `${action}${showPrice ? ` · ${formatBasketMoney(offer.unitAmountPence)}` : ''}`;
  return (
    <div className="product-basket-action">
      <button type="button" aria-label={itemName ? `${buttonLabel}, ${itemName}` : undefined} disabled={!canAddBasketItem(preview.basket, id)} onClick={() => preview.changeQuantity(id, 1)}>
        {buttonLabel}
      </button>
      {quantity > 0 && <Link to={basketBuyHref(search, { edit: true })} state={BUY_FROM_SITE}>View basket ({preview.order.quantity})</Link>}
    </div>
  );
}

export function BundleContents({ name, numbers }) {
  return (
    <ul className="bundle-contents" aria-label={`What's in the ${name}`}>
      {numbers.map(id => {
        const product = PRODUCT_BY_NUMBER[id];
        return (
          <li key={id}>
            <img src={productLeadPhoto(product).src} alt="" width="40" height="50" loading="lazy" decoding="async" />
            <span>{product.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ProductBundleCard({ id, heading: Heading = 'h2' }) {
  const preview = useProductBasketPreview();
  const { promo } = useMetaPromo();
  if (!preview) return null;
  const bundle = PRODUCT_BUNDLES[id];
  const individualPrice = bundle.numbers.reduce((total, productId) => total + PRODUCT_OFFERS[productId].unitAmountPence, 0);

  return (
    <article className="product-bundle-card">
      <div>
        <p className="product-bundle-label">{bundle.bundleLabel}</p>
        <Heading>{bundle.name} · <PriceComparison {...bundlePrice(bundle.unitAmountPence, promo)} /></Heading>
        <p>Save {formatBasketMoney(individualPrice - bundle.unitAmountPence)} against the standard individual prices.</p>
      </div>
      <BundleContents name={bundle.name} numbers={bundle.numbers} />
      <div className="product-bundle-details">
        <p>{SHOWER_SIGNATURE_SCENT} wash and lotion</p>
        <p>{bundlePackaging}{bundle.unitAmountPence >= FREE_PRODUCT_DELIVERY_PENCE && ' Free UK delivery.'}</p>
      </div>
      <AddProductToBasket id={id} productName={bundle.name} showPrice={false} />
    </article>
  );
}

export function ProductBundleCards({ heading }) {
  const preview = useProductBasketPreview();
  if (!preview) return null;
  return (
    <div className="product-bundle-grid">
      {Object.keys(PRODUCT_BUNDLES).map(id => <ProductBundleCard key={id} id={id} heading={heading} />)}
    </div>
  );
}
