import { Link, useLocation } from 'react-router-dom';
import { guidedDestination } from '../lib/guidedLanding.js';
import AwardProof from './AwardProof.jsx';
import ChristmasDeliveryNotice from './ChristmasDeliveryNotice.jsx';
import PriceComparison from './PriceComparison.jsx';
import RitualPreview from './RitualPreview.jsx';
import WelcomeOffer from './metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import { TruckIcon } from './TrustBar.jsx';
import { KITS } from '../data/kits.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { FREE_PRODUCT_DELIVERY_PENCE } from '../lib/productBasket.js';
import { ShopStartingPrice, formatBasketMoney, useProductBasketPreview } from './ProductBasketPreview.jsx';

const ground = KITS.find(({ id }) => id === 'ground');
const ritual = KITS.find(({ id }) => id === 'ritual');

export const HABIT_QUOTE = 'SOLUM turns the shower into a consistent habit';

export function ExpertQuote({ children }) {
  return (
    <figure className="guided-quote">
      <blockquote>“{children}”</blockquote>
      <figcaption>Dr Adil Sheraz, consultant dermatologist</figcaption>
    </figure>
  );
}

export function KitPhoto({ kit, hero = false, promo, showAward = true }) {
  const ritualHero = hero && kit.id === 'ritual';
  const image = ritualHero ? '/products/kit/still.webp' : kit.image;
  const width = ritualHero ? 1200 : kit.id === 'ground' ? 1664 : 1600;
  const sources = ritualHero
    ? '/products/kit/still@600.webp 600w, /products/kit/still@800.webp 800w, /products/kit/still.webp 1200w'
    : `${image.replace('.webp', '@600.webp')} 600w, ${image} ${width}w`;
  return (
    <figure className={`guided-kit-photo${hero ? ' guided-hero-photo' : ''}`}>
      <div>
        <img
          src={image}
          srcSet={sources}
          sizes={hero ? '(max-width: 670px) calc(100vw - 28px), (max-width: 1092px) calc(48vw - 16px), 503px' : '(max-width: 540px) 100vw, 50vw'}
          width={width}
          height={width * 5 / 4}
          alt={`Inside the SOLUM ${kit.name} box with all included products and tools`}
          loading={hero ? 'eager' : 'lazy'}
          fetchPriority={hero ? 'high' : undefined}
        />
        {showAward && (hero || kit.id === 'ritual') && <AwardProof sealOnly />}
      </div>
      {hero && (
        <figcaption>
          Inside {kit.name}{ritualHero && <> · <PriceComparison {...kitDisplayPrice(kit, promo)} /></>}
        </figcaption>
      )}
    </figure>
  );
}

export default function ShowerHero({ headingRef, actionsRef, guided = false, press, children }) {
  const { promo } = useMetaPromo();
  const basketPreview = useProductBasketPreview();
  const { search } = useLocation();
  const startingPrice = kitDisplayPrice(ground, promo);
  return (
    <>
      <div className={`guided-split guided-hero${guided ? ' guided-hero-kit' : ''}`}>
        <div className="guided-hero-copy">
          <p className="guided-purchase-perks">
            {basketPreview ? <ShopStartingPrice /> : <strong>Kits from <PriceComparison {...startingPrice} /></strong>}
            <span><TruckIcon className="guided-detail-icon" />Free UK delivery{basketPreview && ` on ${formatBasketMoney(FREE_PRODUCT_DELIVERY_PENCE)}+`}</span>
            {basketPreview && <Link className="guided-individual-link" to={guidedDestination('/products', search)} reloadDocument>Shop individual products</Link>}
          </p>
          <h1 ref={headingRef} tabIndex={-1}>
            {guided
              ? <>A deeper clean that lasts.<br />Confidence that shows.</>
              : "Better hygiene is a habit. We'll build it with you."}
          </h1>
          <p className="guided-proposition">
            {guided
              ? 'The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.'
              : 'The guided body ritual for men. 10 minutes, scalp to toe, in the shower and after it, for a clean that lasts.'}
          </p>
          <p className="guided-scent">
            <svg className="guided-detail-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 20 19 5M8 16l.5-5.5M8 16l5.5-.5M12 12l.5-5.5M12 12l5.5-.5M16 8l.5-4M16 8l4-.5" />
            </svg>
            <span>Signature scent: <strong>Cedarwood + Vetiver</strong></span>
          </p>
          <div className="guided-hero-award" role="group" aria-label="Esquire Grooming Awards 2026 winner">
            <span className="guided-hero-award-winner">Winner <span>2026</span></span>
            <div className="guided-hero-award-copy">
              <strong>Best Grooming Kit</strong>
              <span>Esquire Grooming Awards</span>
            </div>
          </div>
          <div className="guided-actions" ref={actionsRef}>{children}</div>
          <ChristmasDeliveryNotice giftHref={guidedDestination('/gift', search)} />
          {guided && <WelcomeOffer />}
        </div>
        {guided && <RitualPreview id="ritual-preview" showAward />}
        {guided ? (
          <div className="guided-hero-media">
            {press}
            <KitPhoto kit={ritual} hero promo={promo} showAward={false} />
          </div>
        ) : <KitPhoto kit={ritual} hero promo={promo} />}
      </div>
      {!guided && <ExpertQuote>{HABIT_QUOTE}</ExpertQuote>}
    </>
  );
}
