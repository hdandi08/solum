import { useEffect } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import { PRODUCTS } from '../data/products.js';
import { videoFor } from '../data/productMedia.js';
import Nav from '../components/Nav.jsx';
import SolumFooter from '../components/SolumFooter.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import { capture } from '../lib/analytics.js';
import { markProductDetail } from '../lib/qualifiedVisitTracker';
import { jumpTop } from '../lib/scroll.js';
import ProductGallery from '../components/ProductGallery.jsx';
import { AddProductToBasket, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import {productPhotography} from '../data/productPhotography.js';
import {KITS} from '../data/kits.js';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import PriceComparison from '../components/PriceComparison.jsx';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { buyClick } from '../lib/addToCartTracker.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';

const CSS = `
.pp-buy-options{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;}
.pp-buy-options .pp-cta{margin:0;}
.pp-buy-alternative{font-size:16px;font-weight:600;color:var(--bone);text-underline-offset:4px;}
.pp-sticky-buy{display:none;}
@media(max-width:768px){
  .pp-sticky-buy{position:fixed;inset:auto 0 0;z-index:60;display:flex;justify-content:center;padding:8px 16px calc(8px + env(safe-area-inset-bottom));background:var(--black);border-top:1px solid var(--line);}
  .pp-sticky-buy .pp-cta{width:100%;margin:0;justify-content:center;padding:10px 16px;}
  .pp:has(.pp-sticky-buy){padding-bottom:58px;}
}
.pp{background:var(--black);color:var(--bone);padding-top:64px;}
/* back bar — one level below the global header (NOT a <nav>, so the global nav{position:fixed} rule can't pin it) */
.pp-subbar{position:sticky;top:64px;z-index:90;display:flex;align-items:center;background:rgba(8,9,11,0.82);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);padding:9px 24px;}
.pp-back{display:inline-flex;align-items:center;gap:9px;background:none;border:none;color:var(--bone);font-family:'Barlow Condensed',sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;font-weight:600;cursor:pointer;padding:4px 0;transition:color .2s;}
.pp-back:hover{color:var(--blit);}
.pp-back svg{transition:transform .2s;}
.pp-back:hover svg{transform:translateX(-3px);}
/* HERO — mobile: media full-width on top, info below. Desktop: split (vertical media | info). */
.pp-hero{display:grid;grid-template-columns:1fr;background:#000;}
.pp-hero-media{position:relative;width:100%;aspect-ratio:9/16;max-height:88vh;background:#000;overflow:hidden;}
.pp-hero-info{display:flex;flex-direction:column;justify-content:center;gap:15px;padding:36px 24px 44px;}
@media(min-width:769px){
  /* Cap the hero to the viewport (minus the 64px nav + 43px back bar) so the vertical media
     cover-fills its column and the whole hero — incl. the Shop CTA — fits on one screen. */
  .pp-hero{grid-template-columns:1fr 1fr;height:calc(100vh - 107px);min-height:540px;max-height:860px;align-items:stretch;}
  .pp-hero-media{aspect-ratio:auto;height:100%;max-height:none;}
  .pp-hero-info{padding:48px 6vw;}
}
.pp-num{font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:.15em;color:var(--blit);}
.pp-name{font-family:'Bebas Neue',sans-serif;font-size:clamp(40px,6.5vw,74px);letter-spacing:.04em;line-height:.92;margin:2px 0;color:var(--bone);}
.pp-scent{font-size:15px;font-weight:500;line-height:1.4;color:var(--blit);margin:0;}
.pp-tagline{font-size:17px;font-weight:300;color:var(--mist);max-width:460px;line-height:1.4;}
.pp-body{max-width:760px;margin:0 auto;padding:56px 24px;}
.pp-desc{font-size:16px;line-height:1.7;font-weight:300;color:var(--mist);}
.pp-benefits{list-style:none;padding:0;margin:32px 0;display:flex;flex-direction:column;gap:14px;}
.pp-benefits li{font-size:15px;line-height:1.6;font-weight:300;color:var(--mist);padding-left:18px;position:relative;}
.pp-benefits li::before{content:'';position:absolute;left:0;top:9px;width:6px;height:6px;background:var(--blue);}
.pp-chips{display:flex;flex-wrap:wrap;gap:8px;margin:24px 0;}
.pp-chip{font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;color:var(--bone);border:1px solid var(--line);padding:6px 12px;border-radius:3px;}
.pp-meta{display:flex;gap:24px;flex-wrap:wrap;font-size:13px;color:var(--stone);margin:20px 0;}
.pp-worth{font-size:14px;font-weight:300;color:var(--stone);line-height:1.5;max-width:440px;}
.pp-worth-price{color:var(--bone);font-weight:600;}
.pp-cta{display:inline-flex;align-items:center;gap:8px;background:var(--blue);color:var(--bone);font-weight:600;letter-spacing:2px;text-transform:uppercase;font-size:13px;padding:14px 28px;border-radius:4px;text-decoration:none;margin-top:8px;}
/* bottom product navigator (a div — must not be a <nav>, or the global nav{position:fixed} rule pins it to the header) */
.pp-nav{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--line);max-width:760px;margin:0 auto;padding:30px 24px 52px;}
.pp-nav-link{display:flex;flex-direction:column;gap:5px;text-decoration:none;max-width:48%;}
.pp-nav-link.next{align-items:flex-end;text-align:right;margin-left:auto;}
.pp-nav-eyebrow{font-size:11px;letter-spacing:2px;text-transform:uppercase;color:var(--stone);font-weight:600;}
.pp-nav-name{font-family:'Bebas Neue',sans-serif;font-size:22px;letter-spacing:.04em;color:var(--bone);line-height:1.05;transition:color .2s;}
.pp-nav-link:hover .pp-nav-name{color:var(--blit);}
.pp-hero{max-width:1304px;margin:0 auto;padding:24px 48px 40px;gap:48px;background:var(--black);height:auto;min-height:0;max-height:none;align-items:start;}
.pp-hero-media{aspect-ratio:auto;max-height:none;height:auto;overflow:visible;background:var(--black);}
.pp-hero-info{padding:20px 0;gap:16px;align-self:center;}
.pp-hero .product-gallery-main{aspect-ratio:4/5;max-height:590px;}
.pp-hero .product-gallery-main img{object-fit:contain;}
.pp-usage{border-top:1px solid var(--line);padding-top:18px;max-width:440px;}
.pp-usage h2{font:600 18px 'Barlow Condensed',sans-serif;margin:0 0 8px;color:var(--bone);}
.pp-usage p{font-size:17px;font-weight:300;line-height:1.5;color:var(--mist);margin:0;}
.pp-included{font-size:15px;color:var(--blit);line-height:1.4;margin:0;}
@media(max-width:768px){.pp-hero{padding:16px 24px 36px;gap:24px;}.pp-hero-info{padding:0;}.pp-hero .product-gallery-main{max-height:430px;}.pp-name{font-size:44px;}}
/* ── Outcome story ─────────────────────────────── */
.pp-outcome{max-width:1000px;margin:0 auto;padding:48px 24px 8px;}
.pp-outcome-head{margin-bottom:24px;}
.pp-outcome-headline{font-family:'Barlow Condensed',sans-serif;font-size:clamp(26px,3.4vw,38px);font-weight:700;letter-spacing:.04em;line-height:1.12;color:var(--bone);margin:0 0 12px;text-transform:uppercase;}
.pp-outcome-headline span{color:var(--blit);}
.pp-statpill{display:inline-flex;align-items:center;gap:10px;background:var(--char);border:1px solid var(--blue);border-radius:999px;padding:7px 16px;max-width:100%;}
.pp-statpill strong{font-size:20px;font-weight:700;color:var(--blit);white-space:nowrap;}
.pp-statpill span{font-size:13px;color:var(--stone);line-height:1.35;}
.pp-outcome-grid{display:grid;grid-template-columns:1fr;gap:0;}
.pp-outcome-photo img{width:100%;height:100%;object-fit:cover;display:block;border:1px solid var(--line);}
.pp-ba{padding:18px;}
.pp-ba-label{font-size:11px;letter-spacing:2.5px;text-transform:uppercase;font-weight:600;margin-bottom:7px;}
.pp-ba p{font-size:15px;line-height:1.5;margin:0;}
.pp-ba-now{background:var(--char);border:1px solid var(--line);border-radius:8px 8px 0 0;}
.pp-ba-now .pp-ba-label{color:var(--stone);}
.pp-ba-now p{color:var(--mist);font-weight:300;}
.pp-ba-after{background:#12233a;border:1px solid var(--blue);border-radius:0 0 8px 8px;}
.pp-ba-after .pp-ba-label{color:var(--blit);}
.pp-ba-after p{color:var(--bone);font-weight:400;}
@keyframes ppPulse{0%,100%{box-shadow:0 0 0 0 rgba(74,143,199,.5);}50%{box-shadow:0 0 0 8px rgba(74,143,199,0);}}
.pp-ba-arrow{width:32px;height:32px;border-radius:50%;background:var(--blue);color:var(--bone);display:flex;align-items:center;justify-content:center;font-size:15px;border:3px solid var(--black);animation:ppPulse 2s infinite;position:relative;z-index:2;margin:-16px auto;transform:rotate(90deg);}
.pp-outcome-photo{display:none;}
@media(min-width:769px){
  .pp-outcome-grid{grid-template-columns:2fr 3fr;gap:20px;align-items:stretch;}
  .pp-outcome-photo{display:block;min-height:280px;}
  .pp-outcome-photo img{height:100%;}
  .pp-outcome-panels{align-self:center;}
}
`;

const BACK_ARROW = (
  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 7H2M6 3 2 7l4 4" />
  </svg>
);

export default function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { promo } = useMetaPromo();
  const basketPreview = useProductBasketPreview();
  const idx = PRODUCTS.findIndex(p => p.slug === slug);
  const p = PRODUCTS[idx];

  // Land at the top of the page on navigation (incl. prev/next between products), not at the
  // retained scroll position of wherever the click came from.
  useEffect(() => { jumpTop(); }, [slug]);

  // Return to wherever they came from; fall back to the homepage products grid on a direct landing.
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/products');
  };

  useEffect(() => {
    if (!p) return;
    capture('product_page_viewed', { slug });
    markProductDetail();
  }, [p, slug]);

  if (!p) return <NotFoundPage />;

  const active = PRODUCTS.filter(x => !x.comingSoon);
  const myActiveIdx = active.findIndex(x => x.slug === slug);
  const prev = active[(myActiveIdx - 1 + active.length) % active.length];
  const next = active[(myActiveIdx + 1) % active.length];
  const film = videoFor(slug);
  const photography=productPhotography(p);
  const included = KITS.filter(kit => !kit.hidden && !kit.comingSoon && kit.productNums.includes(p.num));
  const [primaryKit, alternateKit] = included;

  function kitLink(kit, className) {
    if (basketPreview) return <AddProductToBasket id={kit.id} />;
    const destination = guidedDestination('/buy', search, { kit: kit.id });
    return (
      <a className={className} href={destination} data-buy-cta={destination} onClick={event => {
        capture('product_buy_clicked', { slug, kit: kit.id });
        buyClick(event, navigate, destination, kit.id, BUY_FROM_SITE, promo);
      }}>
        Get it in {kit.name} · <PriceComparison {...kitDisplayPrice(kit, promo)} />
      </a>
    );
  }

  return (
    <>
      <style>{CSS}</style>
      <Nav />
      <article className="pp">
        <div className="pp-subbar">
          <button className="pp-back" onClick={goBack}>{BACK_ARROW} Back</button>
          <a href="/products" style={{marginLeft:'auto',color:'var(--bone)',fontSize:14,textUnderlineOffset:4}}>All products ↗</a>
        </div>
        <div className="pp-hero">
          <div className="pp-hero-media">
            <ProductGallery key={slug} product={p} film={film}/>
          </div>
          <div className="pp-hero-info">
            <div className="pp-num">PRODUCT · {p.num}</div>
            <h1 className="pp-name">{p.name}</h1>
            {p.signatureScent && <p className="pp-scent">Signature scent · {p.signatureScent}</p>}
            <p className="pp-tagline">{photography.summary}</p>
            <div className="pp-meta">
              <span>{p.origin}</span>{p.size && <span>{p.size}</span>}{p.lifespan && <span>{p.lifespan}</span>}
            </div>
            <div className="pp-chips">{(p.highlights || []).map(h => <span key={h} className="pp-chip">{h}</span>)}</div>
            <div className="pp-usage"><h2>Where it fits in your routine</h2><p>{photography.usage}</p></div>
            {basketPreview && <AddProductToBasket id={p.num} />}
            {primaryKit ? (
              <>
                <p className="pp-included">Included in {included.map(kit => kit.name).join(' and ')}. Each kit comes with a step-by-step guide.</p>
                <div className="pp-buy-options">
                  {kitLink(primaryKit, 'pp-cta')}
                  {alternateKit && kitLink(alternateKit, 'pp-buy-alternative')}
                </div>
              </>
            ) : <p className="pp-included">Coming soon.</p>}
          </div>
        </div>

        {p.outcome && (
          <section className="pp-outcome">
            <div className="pp-outcome-head">
              <h2 className="pp-outcome-headline">
                {p.outcome.headline}<br /><span>{p.outcome.headlineAccent}</span>
              </h2>
              <div className="pp-statpill">
                <strong>{p.outcome.stat}</strong>
                <span>{p.outcome.statMeaning}</span>
              </div>
            </div>
            <div className="pp-outcome-grid">
              {p.media?.gallery?.[0] && (
                <div className="pp-outcome-photo">
                  <img src={p.media.gallery[0]} alt={`${p.name} in use`} loading="lazy" width="600" height="800" />
                </div>
              )}
              <div className="pp-outcome-panels">
                <div className="pp-ba pp-ba-now">
                  <div className="pp-ba-label">Now</div>
                  <p>{p.outcome.now}</p>
                </div>
                <div className="pp-ba-arrow" aria-hidden="true">→</div>
                <div className="pp-ba pp-ba-after">
                  <div className="pp-ba-label">With SOLUM</div>
                  <p>{p.outcome.after}</p>
                </div>
              </div>
            </div>
          </section>
        )}

        <div className="pp-body">
          <p className="pp-desc">{p.desc}</p>
        </div>

        <div className="pp-body">
          {(p.benefits || []).length > 0 && (
            <ul className="pp-benefits">{p.benefits.map(b => <li key={b}>{b}</li>)}</ul>
          )}
          <Link to="/ritual" className="pp-chip" style={{ display: 'inline-block', marginRight: 8 }}>See the ritual ↗</Link>
          {primaryKit && <div>{kitLink(primaryKit, 'pp-cta')}</div>}
        </div>

        <div className="pp-nav">
          <Link className="pp-nav-link prev" to={`/product/${prev.slug}`}>
            <span className="pp-nav-eyebrow">← Previous</span>
            <span className="pp-nav-name">{prev.name}</span>
          </Link>
          <Link className="pp-nav-link next" to={`/product/${next.slug}`}>
            <span className="pp-nav-eyebrow">Next →</span>
            <span className="pp-nav-name">{next.name}</span>
          </Link>
        </div>
        {primaryKit && <div className="pp-sticky-buy">{kitLink(primaryKit, 'pp-cta')}</div>}
      </article>

      <SolumFooter />
    </>
  );
}
