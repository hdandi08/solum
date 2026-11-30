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

export function KitPhoto({ kit, hero = false, showHeroPrice = true }) {
  const image = hero ? '/products/kit/still.webp' : kit.image;
  const width = hero ? 1200 : kit.id === 'ground' ? 1664 : 1600;
  return (
    <figure className={`guided-kit-photo${hero ? ' guided-hero-photo' : ''}`}>
      <div>
        <img
          src={image}
          srcSet={`${image.replace('.webp', '@600.webp')} 600w, ${image} ${width}w`}
          sizes={hero ? '(max-width: 670px) 100vw, 50vw' : '(max-width: 540px) 100vw, 50vw'}
          width={width}
          height={width * 5 / 4}
          alt={`Inside the SOLUM ${kit.name} box with all included products and tools`}
          loading={hero ? 'eager' : 'lazy'}
          fetchPriority={hero ? 'high' : undefined}
        />
        {kit.id === 'ritual' && <AwardProof sealOnly />}
      </div>
      {hero && <figcaption>Inside {kit.name}{showHeroPrice && ` · £${kit.firstBoxPrice}`}</figcaption>}
    </figure>
  );
}

export default function ShowerHero({ headingRef, children }) {
  const { promo } = useMetaPromo();
  const ritualPrice = kitDisplayPrice(ritual, promo);
  return (
    <>
      <div className="guided-split guided-hero">
        <div className="guided-hero-copy">
          <h1 ref={headingRef} tabIndex={-1}>Shower every day and still don’t feel properly clean?</h1>
          <p className="guided-proposition">An <strong>award-winning shower kit</strong> that makes a scalp-to-toe clean an easy daily habit.</p>
          <p className="guided-scent">
            <svg className="guided-detail-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 20 19 5M8 16l.5-5.5M8 16l5.5-.5M12 12l.5-5.5M12 12l5.5-.5M16 8l.5-4M16 8l4-.5" />
            </svg>
            <span>Signature scent: <strong>Cedarwood + Vetiver</strong></span>
          </p>
          <p className="guided-purchase-perks">
            <strong>{ritualPrice.originalPrice ? <>RITUAL · <PriceComparison {...ritualPrice} /></> : <>Kits from £{ground.firstBoxPrice}</>}</strong>
            <span><TruckIcon className="guided-detail-icon" />Free UK delivery</span>
          </p>
          <div className="guided-actions">{children}</div>
          <WelcomeOffer />
        </div>
        <KitPhoto kit={ritual} hero showHeroPrice={!ritualPrice.originalPrice} />
      </div>
      <ExpertQuote>SOLUM turns the shower into a consistent habit</ExpertQuote>
    </>
  );
}
