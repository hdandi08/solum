import AwardProof from './AwardProof.jsx';
import PriceComparison from './PriceComparison.jsx';
import WelcomeOffer from './metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import { TruckIcon } from './TrustBar.jsx';
import { KITS } from '../data/kits.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';

const ground = KITS.find(({ id }) => id === 'ground');
const ritual = KITS.find(({ id }) => id === 'ritual');

export function ExpertQuote({ children }) {
  return (
    <figure className="guided-quote">
      <blockquote>“{children}”</blockquote>
      <figcaption>Dr Adil Sheraz, consultant dermatologist</figcaption>
    </figure>
  );
}

export function KitPhoto({ kit, hero = false, promo, showAward = true }) {
  const image = hero ? '/products/kit/still.webp' : kit.image;
  const width = hero ? 1200 : kit.id === 'ground' ? 1664 : 1600;
  const sources = hero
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
        {kit.id === 'ritual' && showAward && <AwardProof sealOnly />}
      </div>
      {hero && <figcaption>Inside {kit.name} · <PriceComparison {...kitDisplayPrice(kit, promo)} /></figcaption>}
    </figure>
  );
}

function BackClothPhoto() {
  return (
    <figure className="guided-kit-photo guided-hero-photo">
      <div>
        <img
          className="guided-hero-in-use"
          src="/products/kit/model-back.webp"
          srcSet="/products/kit/model-back@600.webp 600w, /products/kit/model-back.webp 1600w"
          sizes="(max-width: 670px) calc(100vw - 28px), (max-width: 1092px) calc(48vw - 16px), 503px"
          width="1600"
          height="2398"
          alt="The SOLUM Back Scrub Cloth in use across the shoulders"
          fetchPriority="high"
        />
        <div className="guided-hero-award">
          <AwardProof sealOnly />
          <span>RITUAL</span>
        </div>
      </div>
      <figcaption>03 Back Scrub Cloth · Included in both kits</figcaption>
    </figure>
  );
}

export default function ShowerHero({ headingRef, actionsRef, guided = false, children }) {
  const { promo } = useMetaPromo();
  const startingPrice = kitDisplayPrice(ground, promo);
  const purchasePerks = (
    <p className="guided-purchase-perks">
      <strong>Kits from <PriceComparison {...startingPrice} />{guided && ' with GROUND'}</strong>
      <span><TruckIcon className="guided-detail-icon" />Free UK delivery</span>
    </p>
  );
  return (
    <>
      <div className="guided-split guided-hero">
        <div className="guided-hero-copy">
          {guided && purchasePerks}
          <h1 ref={headingRef} tabIndex={-1}>
            {guided ? 'Get properly clean. Step out with confidence.' : 'Shower every day and still don’t feel properly clean?'}
          </h1>
          {guided ? (
            <>
              <p className="guided-proposition">GROUND and RITUAL both give you a step-by-step, scalp-to-toe clean. Wash away sweat and grime after a workout, a sweaty commute or a long day.</p>
              <p className="guided-note">RITUAL adds organic argan oil and a clay mixing bowl.</p>
            </>
          ) : (
            <p className="guided-proposition">An <strong>award-winning shower kit</strong> that makes a scalp-to-toe clean an easy daily habit.</p>
          )}
          {!guided && <p className="guided-scent">
            <svg className="guided-detail-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 20 19 5M8 16l.5-5.5M8 16l5.5-.5M12 12l.5-5.5M12 12l5.5-.5M16 8l.5-4M16 8l4-.5" />
            </svg>
            <span>Signature scent: <strong>Cedarwood + Vetiver</strong></span>
          </p>}
          {!guided && purchasePerks}
          <div className="guided-actions" ref={actionsRef}>{children}</div>
          {guided && <p className="guided-cta-note">Get a kit recommendation in about 30 seconds.</p>}
          <WelcomeOffer />
        </div>
        {guided ? <BackClothPhoto /> : <KitPhoto kit={ritual} hero promo={promo} />}
      </div>
      <ExpertQuote>SOLUM turns the shower into a consistent habit</ExpertQuote>
    </>
  );
}
