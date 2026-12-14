import KitSavings from '../components/KitSavings.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Nav from '../components/Nav.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import { AddProductToBasket, BasketCheckoutLink, BundleContents, formatBasketMoney, ProductBundleCards, ShopStartingPrice, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import { KITS } from '../data/kits.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import { buyClick } from '../lib/addToCartTracker.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { basketBuyHref, FREE_PRODUCT_DELIVERY_PENCE, PRODUCT_POSTAGE_PENCE } from '../lib/productBasket.js';

const kits = KITS.filter(kit => !kit.hidden && !kit.comingSoon);
const description = {
  ground: 'Daily scalp-to-toe care and a weekly clay reset.',
  ritual: 'The full routine with organic argan oil and a clay mixing bowl.',
};

export default function BuyShopPage() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { order } = useProductBasketPreview();
  const { promo, sharedOffer, canEnterCode, retryOffer, reopen, remove, error } = useMetaPromo();
  const checkoutHref = basketBuyHref(search);
  useStorefrontScroll();

  return (
    <>
      <Nav ctaText="Buy" ctaHref={guidedDestination('/buy', search)} />
      <main className="product-basket-page buy-shop">
        <header className="buy-shop-header">
          <h1>Shop bundles and kits</h1>
          <p><ShopStartingPrice /></p>
          <p>Free UK delivery on orders of {formatBasketMoney(FREE_PRODUCT_DELIVERY_PENCE)} or more. {formatBasketMoney(PRODUCT_POSTAGE_PENCE)} postage below that.</p>
          <div className="buy-shop-links">
            <a href="#kits">Kits</a>
            <a href="#bundles">Bundles</a>
            <Link to={guidedDestination('/products', search)} reloadDocument>Individual products</Link>
            {order.quantity > 0 && (
              <BasketCheckoutLink className="buy-shop-checkout" href={checkoutHref}>Checkout · {formatBasketMoney(order.totalPence)}</BasketCheckoutLink>
            )}
          </div>
        </header>
        {(sharedOffer || canEnterCode || promo?.valid) && <div className="product-basket-offer buy-shop-offer">
          {promo?.valid && <strong>{promo.discount_percent}% offer applied</strong>}
          {sharedOffer?.pending && <p role="status">Checking your offer…</p>}
          {sharedOffer && !sharedOffer.pending && !promo?.valid && <p role="status">{sharedOffer.retryable ? 'We couldn’t verify your offer right now.' : 'This offer is unavailable.'}</p>}
          {canEnterCode && <button type="button" onClick={() => reopen({ useCode: true })}>Add discount code</button>}
          {sharedOffer?.retryable && <button type="button" onClick={retryOffer}>Try offer again</button>}
          {(promo?.valid || (sharedOffer && !sharedOffer.pending)) && <button type="button" onClick={remove}>Remove offer</button>}
          {error && <p role="alert">{error}</p>}
        </div>}
        <section id="kits" aria-labelledby="buy-shop-kits">
          <h2 id="buy-shop-kits">Boxed kits</h2>
          <div className="buy-shop-kit-grid">
            {kits.map(kit => {
              const buyHref = guidedDestination('/buy', search, { kit: kit.id });
              return (
                <article className={`product-bundle-card buy-shop-kit${kit.popular ? ' buy-shop-recommended' : ''}`} key={kit.id}>
                  <img className="buy-shop-kit-image" src={kit.image} alt={`SOLUM ${kit.name} kit in its presentation box`} width="640" height="480" />
                  <div className="buy-shop-kit-copy">
                    {kit.popular && <p className="product-bundle-label">Recommended</p>}
                    <h3>{kit.name} · <PriceComparison {...kitDisplayPrice(kit, promo)} /></h3>
                    <p>{description[kit.id]}</p>
                    <KitSavings kit={kit} />
                    <details className="product-basket-included">
                      <summary>What's included · {kit.productNums.length} items</summary>
                      <BundleContents name={kit.name} numbers={kit.productNums} />
                    </details>
                    <div className="buy-shop-kit-actions">
                      <AddProductToBasket id={kit.id} showPrice={false} />
                      <Link className="buy-shop-direct" state={BUY_FROM_SITE} to={buyHref} onClick={event => buyClick(event, navigate, buyHref, kit.id, BUY_FROM_SITE, promo)}>Buy {kit.name} now</Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        <section id="bundles" aria-labelledby="buy-shop-bundles">
          <h2 id="buy-shop-bundles">Bundles</h2>
          <ProductBundleCards heading="h3" />
        </section>
        <Link className="product-basket-continue" to={guidedDestination('/products', search)} reloadDocument>Shop individual products</Link>
      </main>
    </>
  );
}
