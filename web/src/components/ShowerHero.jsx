import AwardProof from './AwardProof.jsx';
import PriceComparison from './PriceComparison.jsx';
import WelcomeOffer from './metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';
import { TruckIcon } from './TrustBar.jsx';
import { KITS } from '../data/kits.js';
import { capture } from '../lib/analytics.js';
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
      <div className={`guided-split guided-hero${guided ? ' guided-hero-kit' : ''}`}>
        <div className="guided-hero-copy">
          {guided && purchasePerks}
          <h1 ref={headingRef} tabIndex={-1}>
            {guided ? 'One kit. A proper clean from scalp to toe.' : 'Shower every day and still don’t feel properly clean?'}
          </h1>
          {guided ? (
            <p className="guided-proposition">Body care products and tools for your whole body. The step-by-step guide shows you what to use and when.</p>
          ) : (
            <p className="guided-proposition">An <strong>award-winning shower kit</strong> with body care products and tools for a proper clean from scalp to toe.</p>
          )}
          <p className="guided-scent">
            <svg className="guided-detail-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 20 19 5M8 16l.5-5.5M8 16l5.5-.5M12 12l.5-5.5M12 12l5.5-.5M16 8l.5-4M16 8l4-.5" />
            </svg>
            <span>Signature scent <strong>Cedarwood + Vetiver</strong></span>
          </p>
          {!guided && purchasePerks}
          <div className="guided-hero-award" role="group" aria-label="Esquire Grooming Awards 2026 winner">
            <span className="guided-hero-award-winner">Winner <span>2026</span></span>
            <div className="guided-hero-award-copy">
              <strong>Best Grooming Kit</strong>
              <span>Esquire Grooming Awards</span>
            </div>
          </div>
          <div className="guided-actions" ref={actionsRef}>{children}</div>
          <div className="guided-hero-followup">
            {guided && <p className="guided-cta-note">Get a kit recommendation in about 30 seconds.</p>}
            <a
              className="guided-film-link"
              href={guided ? '#ritual-preview' : '#ritual'}
              onClick={() => capture('ritual_preview_link_clicked', { page: guided ? 'guided' : 'full' })}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="M5 2.5 13 8l-8 5.5z" /></svg>
              Watch the routine · 30 sec
            </a>
          </div>
          <WelcomeOffer />
        </div>
        {guided ? <KitPhoto kit={ground} hero /> : <KitPhoto kit={ritual} hero promo={promo} />}
      </div>
      <ExpertQuote>SOLUM turns the shower into a consistent habit</ExpertQuote>
    </>
  );
}
