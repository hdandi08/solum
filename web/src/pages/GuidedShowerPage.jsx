import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ShowerHero, { ExpertQuote, HABIT_QUOTE, KitPhoto } from '../components/ShowerHero.jsx';
import AwardProof from '../components/AwardProof.jsx';
import FooterSocialLink from '../components/FooterSocialLink.jsx';
import Nav from '../components/Nav.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import KitCreatorVideos from '../components/KitCreatorVideos.jsx';
import WelcomeOffer from '../components/metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import ProductPhotoSwitcher from '../components/ProductPhotoSwitcher.jsx';
import ProductLineup from '../components/ProductLineup.jsx';
import ProductCards from '../components/ProductCards.jsx';
import {productPhotography,productLeadPhoto} from '../data/productPhotography.js';
import { ARGAN_QUOTE, KIT_SUMMARIES, RITUAL_OUTCOME_PORTRAIT } from '../data/guidedShower.js';
import { KITS } from '../data/kits.js';
import { PRESS } from '../data/press.js';
import { PRODUCTS } from '../data/products.js';
import { RITUALS } from '../data/ritualVideo.js';
import { capture, fbViewContent, ttqViewContent } from '../lib/analytics.js';
import { buyClick, trackAddToCart } from '../lib/addToCartTracker.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { hasAwinMasterTag } from '../lib/awinMasterTag.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { jumpTop } from '../lib/scroll.js';
import { createShowerGuideTracker } from '../lib/showerGuideTracking.js';
import { markGuidedKitViewed } from '../lib/qualifiedVisitTracker.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import { ESQUIRE_AWARD_URL } from '../seo/metadata.js';
import './GuidedShowerPage.css';

const UnboxingFilm = lazy(() => import('../components/UnboxingFilm.jsx'));
const RitualVideoSelector = lazy(() => import('../components/ritual/RitualVideoSelector.jsx'));
const AwardsContent = lazy(() => import('./AwardsPage.jsx').then(({ AwardsContent }) => ({ default: AwardsContent })));
const ContactContent = lazy(() => import('./ContactPage.jsx').then(({ ContactContent }) => ({ default: ContactContent })));
const RitualContent = lazy(() => import('./RitualPage.jsx').then(({ RitualContent }) => ({ default: RitualContent })));

const featuredPress = [
  { name: 'Esquire', logo: '/press/esquire-logo.svg', darkLogo: true, url: ESQUIRE_AWARD_URL },
  ...PRESS.filter(({ tier }) => tier === 'lead'),
];
const publications = [
  ...featuredPress,
  ...PRESS.filter(({ tier }) => tier !== 'lead'),
];
const availableKits = KITS.filter((kit) => kit.id in KIT_SUMMARIES);
const [ground, ritual] = availableKits;
const scrollActionScreens = new Set(['intro', 'why', 'products', 'routine', 'kits', 'kit']);
const pressByKit = new Set(['kits', 'kit']);
const productByNumber = Object.fromEntries(PRODUCTS.map((product) => [product.num, product]));
const guideVisits = new Map();

function MiniPress() {
  return (
    <div className="guided-mini-press" role="group" aria-label="Press coverage">
      <span>As seen in</span>
      {featuredPress.map(({ name, logo, darkLogo, url }) => (
        <a href={url} target="_blank" rel="noreferrer" key={name}>
          <img className={darkLogo ? 'guided-press-dark-logo' : undefined} src={logo} alt={name} />
        </a>
      ))}
    </div>
  );
}

function PressStrip() {
  const listRef = useRef(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  useEffect(() => {
    const list = listRef.current;
    function updateControls() {
      setCanScrollBack(list.scrollLeft > 1);
      setCanScrollForward(list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
    }

    updateControls();
    list.addEventListener('scroll', updateControls, { passive: true });
    window.addEventListener('resize', updateControls);
    return () => {
      list.removeEventListener('scroll', updateControls);
      window.removeEventListener('resize', updateControls);
    };
  }, []);

  function scrollLogos(direction) {
    const list = listRef.current;
    list.scrollBy({ left: direction * list.clientWidth });
  }

  return (
    <aside className="guided-press" aria-label="In the press">
      <div className="guided-press-header">
        <h2>In the press</h2>
        {(canScrollBack || canScrollForward) && (
          <div className="guided-press-arrows">
            <button type="button" className="guided-text" aria-label="Previous press logos" aria-controls="guided-press-logos"
              aria-disabled={!canScrollBack} onClick={() => canScrollBack && scrollLogos(-1)}>
              <span aria-hidden="true">‹</span>
            </button>
            <button type="button" className="guided-text" aria-label="Next press logos" aria-controls="guided-press-logos"
              aria-disabled={!canScrollForward} onClick={() => canScrollForward && scrollLogos(1)}>
              <span aria-hidden="true">›</span>
            </button>
          </div>
        )}
      </div>
      <ul className="guided-press-logos" id="guided-press-logos" ref={listRef}>
        {publications.map(({ name, logo, checkoutLogo, url }) => (
          <li key={name}>
            <a className="guided-press-item" href={url} target="_blank" rel="noreferrer">
              <img src={logo ?? checkoutLogo} alt={name} width="112" height="40" loading="lazy" />
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function ShowerBenefits() {
  return (
    <dl>
      <div>
        <dt>Gentle cleanse</dt>
        <dd>Our sulphate-free amino acid body wash lifts sweat and grime. Formulated at pH 4.5.</dd>
      </div>
      <div>
        <dt>A more thorough clean</dt>
        <dd>The silicone massager helps loosen scalp buildup. A long cloth reaches your back, with a separate soft cloth for intimate areas.</dd>
      </div>
      <div>
        <dt>Softer skin</dt>
        <dd>Fast-absorbing lotion helps hold in moisture.</dd>
      </div>
    </dl>
  );
}

function KitRoutineBenefits() {
  return (
    <section className="guided-kit-benefits" aria-labelledby="guided-kit-benefits-heading">
      <h2 id="guided-kit-benefits-heading">Your daily clean. Your weekly reset.</h2>
      <div className="guided-kit-benefits-grid">
        <article className="guided-kit-benefit">
          <img src="/products/03/use-2.webp" alt="Using the long SOLUM scrub cloth across the back" width="1200" height="1799" loading="lazy" />
          <div>
            <p className="guided-kit-benefit-time">Daily · 10 minutes</p>
            <h3>Clean from scalp to toe</h3>
            <p>Massage your scalp as you shampoo, wash away sweat and grime with the amino acid wash, and reach across your back with the long cloth. Finish with fast-absorbing cedarwood and vetiver lotion.</p>
          </div>
        </article>
        <article className="guided-kit-benefit">
          <img src="/products/05/use-1.webp" alt="Applying SOLUM Moroccan Rhassoul clay from a mixing bowl" width="1200" height="1799" loading="lazy" />
          <div>
            <p className="guided-kit-benefit-time">Weekly · 22 minutes</p>
            <h3>A spa-style reset at home</h3>
            <p>Both kits include Moroccan Rhassoul clay and a textured mitt for a deeper clean. With RITUAL, press organic argan oil into damp skin after rinsing to help it hold on to moisture.</p>
          </div>
        </article>
      </div>
    </section>
  );
}

function FilmDisclosure({ type }) {
  const [open, setOpen] = useState(false);
  const unboxing = type === 'unboxing';
  return (
    <details className="guided-film" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{unboxing ? 'Watch the SOLUM kit unboxing' : 'Watch the shower routine'}</summary>
      {open && (
        <Suspense fallback={<p role="status">Loading video…</p>}>
          {unboxing ? (
            <UnboxingFilm compact title="The kit unboxing" caption="See the box, products and tools. Each kit’s product list shows exactly what’s included." />
          ) : (
            <RitualVideoSelector heading="The daily shower and weekly reset" sub="Follow the products in order. The QR code in your kit opens the full guide." />
          )}
        </Suspense>
      )}
    </details>
  );
}

function ProductDetails({ numbers }) {
  return (
    <ul className="guided-product-links">
      {numbers.map((number) => {
        const product = productByNumber[number];
        const photo=productLeadPhoto(product),photography=productPhotography(product);
        return (
          <li key={number}>
            <details>
              <summary><img className="guided-product-summary-photo" src={photo.src} alt="" width="72" height="90" loading="lazy"/><span>{number} · {product.name}</span></summary>
              <div className="guided-product-detail">
                <Link to={`/product/${product.slug}`} aria-label={`See ${product.name} photographs`}><img src={photo.src} alt={photo.alt} width="600" height="750" loading="lazy" /></Link>
                <div>
                  <p>{product.tag}</p>
                  <p>{photography.summary}</p>
                  <p>{photography.usage}</p>
                  <Link className="guided-text" to={`/product/${product.slug}`}>Full product details ↗</Link>
                </div>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function KitDetails({ kit, gift, headingRef, actionsRef, buyHref, onShop, onOpenRoutine }) {
  const { promo } = useMetaPromo();
  const prices = kitDisplayPrice(kit, promo);
  const isRitual = kit.id === 'ritual';
  const images = [
    { label: 'Inside the box', src: kit.image, srcSet: `${kit.image.replace('.webp', '@600.webp')} 600w, ${kit.image} 1600w`, alt: `Open SOLUM ${kit.name} kit with all products and tools`, width: 1600, height: 2000 },
    { label:'The products',src:kit.id==='ritual'?'/products/kit/group.webp':'/products/kit/ground-group.webp',alt:`The products and tools included in the SOLUM ${kit.name} kit`,width:1600,height:1067 },
    { label: 'The outside', src: '/products/kit/outer-box.webp', srcSet: '/products/kit/outer-box@600.webp 600w, /products/kit/outer-box.webp 1600w', alt: 'Closed black SOLUM box with blue edging', width: 1600, height: 1067 },
  ];
  return (
    <div className="guided-kit-details">
      <div className="guided-kit-intro">
        <h1 ref={headingRef} tabIndex={-1}>{kit.name} · <PriceComparison {...prices} /></h1>
        <p>{KIT_SUMMARIES[kit.id]}</p>
        <p className="guided-note">One-time purchase · {kit.productNums.length} products and tools · QR guide included</p>
        <div className="guided-kit-purchase">
          <a ref={actionsRef} className="guided-primary" href={buyHref} data-buy-cta={buyHref} onClick={(event) => onShop(event, buyHref)}>Buy {kit.name}</a>
          {isRitual && <AwardProof compact />}
        </div>
        <WelcomeOffer />
        {!isRitual && <MiniPress />}
      </div>
      <div className="guided-split">
        <div>
          <ProductPhotoSwitcher label={`View the ${kit.name} box`} images={images} caption={gift ? 'The SOLUM box they’ll open.' : 'Your products and tools come together in the SOLUM box.'} />
          <FilmDisclosure type="unboxing" />
        </div>
        <div>
          <h2>Everything in the box</h2>
          <ProductDetails numbers={kit.productNums} />
          {isRitual && <ExpertQuote>{ARGAN_QUOTE}</ExpertQuote>}
          <details className="guided-routine">
            <summary>See the daily and weekly steps</summary>
            <h3>Daily · 10 minutes</h3>
            <ol>{RITUALS.daily.products.map(({ num, name }) => <li key={num}>{name}</li>)}</ol>
            <h3>Weekly · 22 minutes</h3>
            <ol>{RITUALS.weekly.products.filter(({ num }) => kit.productNums.includes(num)).map(({ num, name }) => <li key={num}>{name}</li>)}</ol>
            <button type="button" className="guided-text" onClick={onOpenRoutine}>See the shower routine</button>
          </details>
        </div>
      </div>
    </div>
  );
}

export default function GuidedShowerPage() {
  const { promo, welcomeAvailable } = useMetaPromo();
  const showWelcome = welcomeAvailable && !promo?.valid;
  const { key, pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const href = (pathname, options) => guidedDestination(pathname, search, options);
  const buyHref = (item) => href(showWelcome ? '/welcome' : '/buy', { kit: item.id });
  const [incomingKit] = useState(() => availableKits.find((item) => item.id === new URLSearchParams(search).get('welcome_kit')));
  const entry = state?.showerGuide;
  const visitKey = entry?.visitKey ?? key;
  const [tracking] = useState(() => guideVisits.get(visitKey) ?? createShowerGuideTracker(capture, { previous: entry?.tracking }));
  const depth = entry?.depth ?? 0;
  const restoredScreen = {
    age: 'kits', intent: 'kits', problems: 'kits', outcomes: 'kits', benefits: 'kits', welcome: 'kit',
  }[entry?.screen] ?? entry?.screen;
  const screen = restoredScreen ?? (incomingKit ? 'kit' : 'intro');
  const hasSharedContent = ['press', 'routine', 'contact'].includes(screen);
  const kit = availableKits.find(({ id }) => id === (entry?.kitId ?? incomingKit?.id));
  const headingRef = useRef(null);
  const actionsRef = useRef(null);
  const [sharedHeading, setSharedHeading] = useState(null);
  const registerSharedHeading = useCallback((heading) => {
    setSharedHeading(heading);
    heading?.focus({ preventScroll: true });
  }, []);
  const [scrolledActionsKey, setScrolledActionsKey] = useState(null);
  const showScrollActions = scrollActionScreens.has(screen) && scrolledActionsKey === key;
  const gift = new URLSearchParams(search).get('gift') === '1' || entry?.draft?.intent === 'gift';
  const canGoBack = screen !== 'intro' && (depth > 0 || Boolean(incomingKit));
  const fullHref = href('/full');
  const nav = [
    [openWhy, 'Why SOLUM'],
    [() => go('products'), 'Products'],
    [() => go('routine'), 'The Ritual'],
    [() => go('press'), 'Awards & Press'],
    [() => go('contact'), 'Contact'],
  ];

  useStorefrontScroll();

  useEffect(() => {
    const anchor = actionsRef.current ?? headingRef.current ?? sharedHeading;
    if (!scrollActionScreens.has(screen) || !anchor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      const aboveHeader = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 64);
      setScrolledActionsKey(aboveHeader ? key : null);
    }, { rootMargin: '-64px 0px 0px 0px' });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [key, screen, sharedHeading]);

  useLayoutEffect(() => {
    guideVisits.set(visitKey, tracking);
  }, [tracking, visitKey]);

  useEffect(() => {
    tracking.viewed();
  }, [tracking]);

  useEffect(() => {
    if (screen !== 'intro') {
      tracking.stepViewed(screen);
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [screen, tracking]);

  function go(next, item = kit) {
    if (next === screen) return;
    if (next === 'kits') tracking.compareOpened(screen);
    navigate({ pathname, search }, { state: { showerGuide: { visitKey, screen: next, kitId: item?.id, depth: depth + 1 } } });
  }

  function goBack() {
    if (depth > 0) {
      navigate(-1);
      return;
    }
    const previous = screen === 'kit' ? 'kits' : 'intro';
    navigate({ pathname, search }, { replace: true, state: { showerGuide: { visitKey, screen: previous, kitId: kit?.id, depth: 0 } } });
  }

  function openWhy() {
    go('why');
  }

  function openProducts(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go('products');
  }

  function openIntro(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (screen === 'intro') jumpTop();
    else go('intro');
  }

  function trackExit(destination) {
    tracking.exited(screen, destination);
  }

  const trackKitViewed = useCallback((item) => {
    markGuidedKitViewed();
    if (!tracking.kitViewed(item.id)) return;
    fbViewContent(item.id, item.firstBoxPrice);
    ttqViewContent(item.id, item.name, item.firstBoxPrice);
  }, [tracking]);

  function viewKit(item) {
    go('kit', item);
    trackKitViewed(item);
  }

  function shopKit(event, destination, item = kit) {
    trackKitViewed(item);
    tracking.exited(screen, showWelcome ? 'welcome' : 'buy', item.id);
    const attribution = tracking.checkoutAttribution();
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && hasAwinMasterTag()) {
      // A document navigation may discard the in-memory guide. Keep this
      // entry's tracking state available when the shopper returns to it.
      const history = window.history;
      try {
        history.replaceState({ ...history.state, usr: { ...state, showerGuide: {
          visitKey, screen, kitId: kit?.id, depth, tracking: tracking.snapshot(),
        } } }, '');
      } catch { /* The kit and checkout still open. */ }
    }
    const checkoutState = {
      ...BUY_FROM_SITE,
      guidedCheckout: { kit: item.id, attribution },
    };
    if (!showWelcome) {
      buyClick(event, navigate, destination, item.id, checkoutState, promo);
      return;
    }
    trackAddToCart(item.id, attribution, { promo });
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(destination, { state: checkoutState });
  }

  function buyLink(item, className) {
    const destination = buyHref(item);
    return <a key={item.id} className={className} href={destination} data-buy-cta={destination} onClick={(event) => shopKit(event, destination, item)}>Buy {item.name}</a>;
  }

  function shopKitsButton() {
    return <button className="guided-primary" type="button" onClick={() => go('kits')}>Shop kits</button>;
  }

  function scrollActions() {
    if (screen === 'kit') return buyLink(kit, 'guided-primary');
    if (screen === 'kits') return [buyLink(ritual, 'guided-primary'), buyLink(ground, 'guided-secondary')];
    if (screen === 'intro' || screen === 'products') return shopKitsButton();
    return <button className="guided-primary" type="button" onClick={() => go('kits')}>Compare kits</button>;
  }

  useEffect(() => {
    if (incomingKit) trackKitViewed(incomingKit);
  }, [incomingKit, trackKitViewed]);

  return (
    <div className={`guided-page${showScrollActions ? ' guided-page-with-actions' : ''}`}>
      <Nav links={nav} ctaText="Choose your kit" ctaAction={() => go('kits')} wordmarkHref={href('/')} onWordmarkClick={openIntro} />
      <main className="guided-main" data-track="guided-shower">
        {canGoBack && <div className="guided-controls"><button className="guided-text" type="button" onClick={goBack}>‹ Back</button></div>}
        <div className={hasSharedContent ? undefined : `guided-screen guided-screen-${screen}`}>
          {screen === 'intro' && (
            <>
              <ShowerHero headingRef={headingRef} actionsRef={actionsRef} guided press={<PressStrip />}>
                {shopKitsButton()}
              </ShowerHero>
              <ProductLineup onExplore={openProducts} />
              <ExpertQuote>{HABIT_QUOTE}</ExpertQuote>
            </>
          )}
          {screen === 'why' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>Why SOLUM</h1>
              <p className="guided-proposition">A guided routine that fits into the 10 minutes you already spend in the shower.</p>
              <p>Numbered products and a step-by-step guide show you what to use, where and in what order, from scalp to toe.</p>
              <div className="guided-split guided-why-details">
                <div className="guided-why"><ShowerBenefits /></div>
                <figure>
                  <img src="/products/kit/daily-original-collage@900.webp" width="900" height="500" alt="The SOLUM products and tools for the daily shower" />
                </figure>
              </div>
              <div className="guided-actions">
                <button className="guided-primary" type="button" onClick={() => go('kits')}>Compare kits</button>
                <button className="guided-text" type="button" onClick={goBack}>Back to the guide</button>
              </div>
              <FilmDisclosure type="ritual" />
            </>
          )}
          {screen === 'press' && (
            <Suspense fallback={<p role="status">Loading awards and press…</p>}>
              <AwardsContent headingRef={registerSharedHeading} kitHref={buyHref(ritual)} onShop={(event) => shopKit(event, buyHref(ritual), ritual)}
                ritualHref={href('/ritual')} onRitual={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  go('routine');
                }} />
            </Suspense>
          )}
          {screen === 'products' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>The products and tools</h1>
              <p>See the actual products and tools. Every number has a clear place in your daily shower or weekly reset.</p>
              <div className="guided-actions" ref={actionsRef}>
                {shopKitsButton()}
              </div>
              <ProductCards products={ritual.productNums.map((num) => productByNumber[num])} />
            </>
          )}
          {screen === 'routine' && (
            <Suspense fallback={<p role="status">Loading the ritual…</p>}>
              <RitualContent headingRef={registerSharedHeading} onShop={() => go('kits')} />
            </Suspense>
          )}
          {screen === 'contact' && (
            <Suspense fallback={<p role="status">Loading contact details…</p>}>
              <ContactContent headingRef={registerSharedHeading} />
            </Suspense>
          )}
          {screen === 'kits' && (
            <>
              <div className="guided-kits">
                <article className="guided-recommendation">
                  <div className="guided-recommendation-content">
                    <div className="guided-recommendation-copy">
                      <h1 ref={headingRef} tabIndex={-1}>{gift ? 'Find their shower kit' : 'Step out clean and confident.'}</h1>
                      <p><strong>We recommend RITUAL.</strong> {gift
                        ? 'Give them a guided shower kit with a weekly Moroccan clay reset and cold-pressed organic argan oil.'
                        : 'A guided 10-minute clean from scalp to toe, with a weekly Moroccan clay reset finished with cold-pressed organic argan oil.'}</p>
                    </div>
                    <div className="guided-recommendation-next">
                      <div className="guided-recommendation-proof">
                        <div>
                          <h2>RITUAL · <PriceComparison {...kitDisplayPrice(ritual, promo)} /></h2>
                          <p className="guided-note">Free UK delivery</p>
                        </div>
                        <AwardProof compact />
                      </div>
                      <div className="guided-actions" ref={actionsRef}>
                        {buyLink(ritual, 'guided-primary')}
                        <button className="guided-text" type="button" onClick={() => viewKit(ritual)}>View RITUAL kit</button>
                      </div>
                    </div>
                  </div>
                  {gift ? <KitPhoto kit={ritual} showAward={false} /> : (
                    <img className="guided-recommendation-photo" src={RITUAL_OUTCOME_PORTRAIT} alt="Man holding SOLUM Organic Argan Body Oil with its dropper" width="1200" height="1799" />
                  )}
                </article>
                <article className="guided-ground-option">
                  <div>
                    <h2>GROUND · <PriceComparison {...kitDisplayPrice(ground, promo)} /></h2>
                    <p>{KIT_SUMMARIES.ground}</p>
                  </div>
                  <div className="guided-actions">
                    {buyLink(ground, 'guided-secondary')}
                    <button className="guided-text" type="button" onClick={() => viewKit(ground)}>View GROUND kit</button>
                  </div>
                </article>
              </div>
              <WelcomeOffer prominent />
              <KitRoutineBenefits />
              <KitCreatorVideos />
              <MiniPress />
              <FilmDisclosure type="unboxing" />
            </>
          )}
          {screen === 'kit' && <KitDetails kit={kit} gift={gift} headingRef={headingRef} actionsRef={actionsRef} buyHref={buyHref(kit)} onShop={shopKit} onOpenRoutine={() => go('routine')} />}
        </div>
        {screen !== 'intro' && screen !== 'press' && !pressByKit.has(screen) && <MiniPress />}
        <footer className="guided-footer" role="contentinfo" aria-label="SOLUM support">
          <button className="guided-text" type="button" onClick={() => go('contact')}>Contact</button>
          <Link className="guided-text" to={href('/terms', { hash: '#s6' })}>Delivery &amp; returns</Link>
          <Link className="guided-text" to={href('/privacy')}>Privacy</Link>
          <Link className="guided-text" to={href('/guide')}>Shower guides</Link>
          {screen !== 'products' && <Link className="guided-text" to="/products" onClick={openProducts}>All products</Link>}
          <Link className="guided-text" to={fullHref} onClick={() => trackExit('full')}>Full site</Link>
          <div className="guided-footer-socials">
            <FooterSocialLink platform="instagram" className="guided-text" />
            <FooterSocialLink platform="tiktok" className="guided-text" />
          </div>
          <p className="guided-footer-company">Bysolum Ltd · Company No. 17117056</p>
        </footer>
        {showScrollActions && <div className="guided-scroll-actions" role="group" aria-label="Quick kit actions">
          <div>{scrollActions()}</div>
        </div>}
      </main>
    </div>
  );
}
