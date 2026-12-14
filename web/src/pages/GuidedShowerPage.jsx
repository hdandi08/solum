import KitSavings from '../components/KitSavings.jsx';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ShowerHero, { ExpertQuote, HABIT_QUOTE, KitPhoto } from '../components/ShowerHero.jsx';
import AwardProof from '../components/AwardProof.jsx';
import FooterSocialLink from '../components/FooterSocialLink.jsx';
import Nav from '../components/Nav.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import KitCreatorVideos from '../components/KitCreatorVideos.jsx';
import KitContentsList from '../components/KitContentsList.jsx';
import { AddProductToBasket, ShopStartingPrice, ProductBundleCards, useProductBasketPreview } from '../components/ProductBasketPreview.jsx';
import { SHOP_BUNDLES_AND_KITS } from '../lib/productBasket.js';
import WelcomeOffer from '../components/metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import ProductPhotoSwitcher from '../components/ProductPhotoSwitcher.jsx';
import ProductLineup from '../components/ProductLineup.jsx';
import ProductCards from '../components/ProductCards.jsx';
import {productPhotography,productLeadPhoto} from '../data/productPhotography.js';
import { ARGAN_QUOTE, KIT_SUMMARIES, RITUAL_OUTCOME_PORTRAIT } from '../data/guidedShower.js';
import { KITS } from '../data/kits.js';
import { CARL_THOMPSON, PRESS } from '../data/press.js';
import { PRODUCT_BY_NUMBER as productByNumber } from '../data/products.js';
import { RITUALS } from '../data/ritualVideo.js';
import { capture, fbViewContent, ttqViewContent } from '../lib/analytics.js';
import { buyClick, trackAddToCart } from '../lib/addToCartTracker.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { hasAwinMasterTag } from '../lib/awinMasterTag.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { WIZARD_PATH } from '../lib/storefrontPath.js';
import { kitDisplayPrice } from '../lib/kitOrder.js';
import { jumpTop } from '../lib/scroll.js';
import { createShowerGuideTracker } from '../lib/showerGuideTracking.js';
import { markGuidedKitViewed, markProductDetail } from '../lib/qualifiedVisitTracker.js';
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
const ground = availableKits.find(kit => kit.id === 'ground');
const ritual = availableKits.find(kit => kit.id === 'ritual');
const scrollActionScreens = new Set(['intro', 'why', 'products', 'routine', 'kits', 'kit']);
const pressByKit = new Set(['kits', 'kit']);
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

function SolumStory({ headingRef, tracking, step, children }) {
  const { promo } = useMetaPromo();
  const Heading = headingRef ? 'h1' : 'h2';
  const SectionHeading = headingRef ? 'h2' : 'h3';
  const RoutineHeading = headingRef ? 'h3' : 'h4';
  const storyRef = useRef(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio < .6) continue;
        tracking.storySectionViewed(step, entry.target.dataset.storySection);
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '-64px 0px -64px', threshold: .6 });
    storyRef.current.querySelectorAll('[data-story-section]').forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [step, tracking]);

  function openProduct(product) {
    tracking.storyProductOpened(step, product);
    markProductDetail();
  }

  return (
    <section ref={storyRef} className="guided-solum-story" aria-labelledby="guided-solum-story-heading">
      <header className="guided-split guided-solum-story-intro">
        <div>
          <p className="guided-story-label">Why SOLUM</p>
          <Heading id="guided-solum-story-heading" data-story-section="overview" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            Step out clean and confident.
          </Heading>
          <p className="guided-solum-story-value">A guided, scalp-to-toe shower routine for men.</p>
          <p>Numbered body care and tools come together in one kit. The step-by-step guide shows you what to use, where and in what order.</p>
          {children}
        </div>
        <img className="guided-solum-story-portrait" src={RITUAL_OUTCOME_PORTRAIT} alt="Man holding SOLUM Organic Argan Body Oil with its dropper" width="1200" height="1799" loading={headingRef ? 'eager' : 'lazy'} />
      </header>
      <section className="guided-kit-benefits" aria-labelledby="guided-kit-benefits-heading">
        <SectionHeading id="guided-kit-benefits-heading" className="guided-story-section-heading">Your daily clean. Your weekly reset.</SectionHeading>
        <div className="guided-kit-benefits-grid">
          <article className="guided-kit-benefit">
            <img src="/products/03/use-2.webp" alt="Using the long SOLUM scrub cloth across the back" width="1200" height="1799" loading="lazy" />
            <div>
              <p className="guided-story-label">Daily · 10 minutes</p>
              <RoutineHeading className="guided-story-routine-heading" data-story-section="daily">Clean from scalp to toe</RoutineHeading>
              <ul>
                <li><strong>Scalp.</strong> The silicone massager helps loosen buildup as you shampoo.</li>
                <li><strong>Body.</strong> The sulphate-free amino acid wash lifts sweat and grime. The long scrub cloth reaches across your back. Use the {productByNumber['08'].name} for intimate areas.</li>
                <li><strong>After the shower.</strong> The fast-absorbing cedarwood and vetiver lotion leaves skin feeling comfortable.</li>
              </ul>
            </div>
          </article>
          <article className="guided-kit-benefit guided-kit-benefit-weekly">
            <img src="/products/05/use-1.webp" alt="Applying SOLUM Moroccan Rhassoul clay from a mixing bowl" width="1200" height="1799" loading="lazy" />
            <div>
              <p className="guided-story-label">Weekly · 22 minutes</p>
              <RoutineHeading className="guided-story-routine-heading" data-story-section="weekly">A spa-style reset at home</RoutineHeading>
              <ul>
                <li><strong>Deep clean.</strong> Both kits include Moroccan Rhassoul clay and a textured mitt to lift dead skin.</li>
                <li><strong>Scalp.</strong> Use the silicone massager for a longer scalp massage.</li>
                <li><strong>Finish.</strong> RITUAL includes organic, cold-pressed argan oil. Press it into damp skin after rinsing to help it hold on to moisture.</li>
              </ul>
            </div>
          </article>
        </div>
      </section>
      <section className="guided-story-kits" aria-labelledby="guided-story-kits-heading">
        <SectionHeading id="guided-story-kits-heading" className="guided-story-section-heading" data-story-section="kit_contents">What’s in each kit</SectionHeading>
        <dl>
          <div>
            <dt>GROUND · <PriceComparison {...kitDisplayPrice(ground, promo)} /></dt>
            <dd>The complete daily routine and weekly clay reset, with a step-by-step guide in the box.</dd>
          </div>
          <div>
            <dt>RITUAL · <PriceComparison {...kitDisplayPrice(ritual, promo)} /></dt>
            <dd>Everything in GROUND, plus cold-pressed organic argan oil to finish and a bowl for mixing your clay.</dd>
          </div>
        </dl>
        <details className="guided-routine" onToggle={(event) => {
          if (event.target === event.currentTarget && event.currentTarget.open) tracking.storyProductsOpened(step);
        }}>
          <summary>Explore every product and tool</summary>
          <ProductDetails numbers={ritual.productNums} onProductOpen={openProduct} />
        </details>
      </section>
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

function ProductDetails({ numbers, onProductOpen }) {
  return (
    <ul className="guided-product-links">
      {numbers.map((number) => {
        const product = productByNumber[number];
        const photo=productLeadPhoto(product),photography=productPhotography(product);
        return (
          <li key={number}>
            <details onToggle={onProductOpen && ((event) => {
              if (event.currentTarget.open) onProductOpen(product.slug);
            })}>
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

function KitDetails({ kit, gift, headingRef, actionsRef, buyHref, onShop, onOpenRoutine, showKitBasket }) {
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
        <div className="guided-kit-purchase" ref={actionsRef}>
          {showKitBasket
            ? <AddProductToBasket id={kit.id} showPrice={false} />
            : <a className="guided-primary" href={buyHref} data-buy-cta={buyHref} onClick={(event) => onShop(event, buyHref)}>Buy {kit.name}</a>}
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
  const basketPreview = useProductBasketPreview();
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
  const showKitBasket = Boolean(basketPreview) && !gift;
  const canGoBack = screen !== 'intro' && (depth > 0 || Boolean(incomingKit));
  const fullHref = href('/');
  const nav = [
    [openWhy, 'Why SOLUM'],
    [() => go('products'), 'Products'],
    [() => go('routine'), 'Shower routine'],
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
    if (showKitBasket) return <AddProductToBasket key={item.id} id={item.id} showPrice={false} />;
    const destination = buyHref(item);
    return <a key={item.id} className={className} href={destination} data-buy-cta={destination} onClick={(event) => shopKit(event, destination, item)}>Buy {item.name}</a>;
  }

  function shopKitsButton() {
    return <button className="guided-primary" type="button" onClick={() => go('kits')}>{showKitBasket ? SHOP_BUNDLES_AND_KITS : 'Shop kits'}</button>;
  }

  function scrollActions() {
    if (screen === 'kit') return buyLink(kit, 'guided-primary');
    if (screen === 'kits') return [buyLink(ritual, 'guided-primary'), buyLink(ground, 'guided-secondary')];
    if (['intro', 'why', 'products'].includes(screen)) return shopKitsButton();
    return <button className="guided-primary" type="button" onClick={() => go('kits')}>{showKitBasket ? SHOP_BUNDLES_AND_KITS : 'Compare kits'}</button>;
  }

  useEffect(() => {
    if (incomingKit) trackKitViewed(incomingKit);
  }, [incomingKit, trackKitViewed]);

  return (
    <div className={`guided-page${showScrollActions ? ' guided-page-with-actions' : ''}`}>
      <Nav links={nav} ctaText={showKitBasket ? SHOP_BUNDLES_AND_KITS : 'Choose your kit'} ctaAction={() => go('kits')} wordmarkHref={href(WIZARD_PATH)} onWordmarkClick={openIntro} />
      <main className="guided-main" data-track="guided-shower">
        {canGoBack && <div className="guided-controls"><button className="guided-text" type="button" onClick={goBack}>‹ Back</button></div>}
        <div className={hasSharedContent ? undefined : `guided-screen guided-screen-${screen}`}>
          {screen === 'intro' && (
            <>
              <ShowerHero headingRef={headingRef} actionsRef={actionsRef} guided press={<PressStrip />}>
                {shopKitsButton()}
              </ShowerHero>
              <section className="guided-home-kits" aria-labelledby="guided-home-kits-heading">
                <h2 id="guided-home-kits-heading">{showKitBasket ? 'Bundles and kits' : 'Find your shower kit'}</h2>
                <div className="guided-home-kit-grid">
                  {availableKits.map(item => (
                    <article className="guided-home-kit" key={item.id}>
                      <KitPhoto kit={item} showAward={false} />
                      <div>
                        {item.popular && <p className="guided-note">Recommended</p>}
                        <h3>{item.name} · <PriceComparison {...kitDisplayPrice(item, promo)} /></h3>
                        <p>{item.id === 'ritual'
                          ? 'Adds Organic Argan Body Oil and the Clay Mixing Bowl to the daily shower and weekly clay reset.'
                          : 'The guided daily shower and weekly clay reset.'}</p>
                        {item.id === 'ritual' && <p className="guided-note">Esquire Best Grooming Kit 2026</p>}
                        {buyLink(item, item.id === 'ritual' ? 'guided-primary' : 'guided-secondary')}
                        {showKitBasket && <KitSavings kit={item} />}
                        <KitContentsList kit={item} />
                      </div>
                    </article>
                  ))}
                </div>
                {showKitBasket && <ProductBundleCards heading="h3" />}
              </section>
              <ProductLineup onExplore={openProducts} />
              <ExpertQuote>{HABIT_QUOTE}</ExpertQuote>
            </>
          )}
          {screen === 'why' && (
            <>
              <SolumStory headingRef={headingRef} tracking={tracking} step={screen}>
                <div className="guided-actions" ref={actionsRef}>{shopKitsButton()}</div>
              </SolumStory>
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
                {basketPreview && <Link className="guided-secondary" to={href('/products')}>Buy individual products</Link>}
              </div>
              {showKitBasket && <ProductBundleCards />}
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
                {showKitBasket && (
                  <>
                    <header>
                      <h1 ref={headingRef} tabIndex={-1}>Bundles and kits</h1>
                      <div className="guided-kit-shop-options">
                        <ShopStartingPrice />
                      </div>
                      <div className="guided-kit-shop-options guided-shop-jumps">
                        <button className="guided-individual-link" type="button" onClick={() => document.getElementById('guided-complete-kits')?.scrollIntoView({ block: 'start' })}>See complete kits</button>
                        <Link className="guided-individual-link" to={href('/products')}>Shop individual products</Link>
                      </div>
                    </header>
                    <section aria-labelledby="guided-bundles-heading">
                      <h2 id="guided-bundles-heading">Bundles</h2>
                      <ProductBundleCards heading="h3" />
                    </section>
                    <h2 id="guided-complete-kits">Complete kits</h2>
                  </>
                )}
                <article className="guided-recommendation">
                  <div className="guided-recommendation-content">
                    <div className="guided-recommendation-copy">
                      {!showKitBasket && <h1 ref={headingRef} tabIndex={-1}>{gift ? 'Find their shower kit' : 'Choose your shower kit.'}</h1>}
                      <p><strong>We recommend RITUAL.</strong> {gift
                        ? 'Give them a guided shower kit with a weekly Moroccan clay reset and cold-pressed organic argan oil.'
                        : 'The guided daily shower and weekly Moroccan clay reset, with cold-pressed organic argan oil and a mixing bowl.'}</p>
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
                  <KitPhoto kit={ritual} showAward={false} />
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
              <KitCreatorVideos />
              <figure className="guided-quote">
                <blockquote>“{CARL_THOMPSON.quote}”</blockquote>
                <figcaption><a href={CARL_THOMPSON.url} target="_blank" rel="noreferrer">{CARL_THOMPSON.name}</a> · On how SOLUM explains the routine</figcaption>
              </figure>
              <SolumStory tracking={tracking} step={screen} />
              <MiniPress />
              <FilmDisclosure type="unboxing" />
            </>
          )}
          {screen === 'kit' && <KitDetails kit={kit} gift={gift} headingRef={headingRef} actionsRef={actionsRef} buyHref={buyHref(kit)} onShop={shopKit} onOpenRoutine={() => go('routine')} showKitBasket={showKitBasket} />}
        </div>
        {screen !== 'intro' && screen !== 'press' && !pressByKit.has(screen) && <MiniPress />}
        <footer className="guided-footer" role="contentinfo" aria-label="SOLUM support">
          <button className="guided-text" type="button" onClick={() => go('contact')}>Contact</button>
          <Link className="guided-text" to={href('/terms', { hash: '#s6' })}>Delivery &amp; returns</Link>
          <Link className="guided-text" to={href('/privacy')}>Privacy</Link>
          <Link className="guided-text" to={href('/guide')}>Shower guides</Link>
          {screen !== 'products' && <Link className="guided-text" to="/products" onClick={openProducts}>All products</Link>}
          {showWelcome && <Link className="guided-text" to={href('/welcome', { kit: ground.id })} state={BUY_FROM_SITE}>Get 10% off</Link>}
          <Link className="guided-text" to={`${fullHref}#refill-updates`}>Get refill updates</Link>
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
