import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ShowerHero, { ExpertQuote, KitPhoto } from '../components/ShowerHero.jsx';
import AwardProof from '../components/AwardProof.jsx';
import Nav from '../components/Nav.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import WelcomeOffer from '../components/metaPromo/WelcomeOffer.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import ProductPhotoSwitcher from '../components/ProductPhotoSwitcher.jsx';
import ProductLineup from '../components/ProductLineup.jsx';
import ProductCards from '../components/ProductCards.jsx';
import {productPhotography,productLeadPhoto} from '../data/productPhotography.js';
import { ARGAN_QUOTE, BARRIER_ALTERNATIVES, BENEFITS, INTENT_LABELS, INTENT_QUESTION, KIT_SUMMARIES, RITUAL_OUTCOME_PORTRAIT, SURVEY } from '../data/guidedShower.js';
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
const scrollActionScreens = new Set(['intro', 'why', 'products', 'routine', 'benefits', 'kits', 'kit']);
const pressByKit = new Set(['benefits', 'kits', 'kit']);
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
        {publications.map(({ name, logo, checkoutLogo, darkLogo, url }) => (
          <li key={name}>
            <a className="guided-press-item" href={url} target="_blank" rel="noreferrer">
              <img className={darkLogo ? 'guided-press-dark-logo' : undefined} src={logo ?? checkoutLogo} alt={name} width="112" height="40" loading="lazy" />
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
        <dd>Fast-absorbing lotion helps hold in moisture. Both kits pair a Korean bathhouse-inspired exfoliating mitt with Moroccan clay for a deeper weekly reset. RITUAL adds argan oil.</dd>
      </div>
    </dl>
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

function SurveyQuestion({ question, headingRef, gift, selected, onChange, onNext, alternatives, onAlternative }) {
  const { step, choices, giftQuestion } = question;
  const all = selected.length === choices.length;
  return (
    <>
      <p className="guided-step">Step {step} of 3</p>
      <h1 ref={headingRef} tabIndex={-1}>{gift ? giftQuestion : question.question}</h1>
      <p className="guided-note">Choose as many as you like.</p>
      <div className="guided-answer-grid">
        {choices.map(({ id, label, gift: giftLabel, image }) => (
          <button
            className="guided-option" key={id} type="button" aria-pressed={selected.includes(id)}
            onClick={() => onChange(selected.includes(id) ? selected.filter((answer) => answer !== id) : [...selected, id])}
          >
            <img src={image} alt="" width="48" height="48" />
            <span>{gift && giftLabel ? giftLabel : label}</span>
          </button>
        ))}
      </div>
      <div className="guided-survey-actions">
        <button className="guided-option" type="button" aria-pressed={all} onClick={() => onChange(all ? [] : choices.map(({ id }) => id))}>
          All of the above
        </button>
        <button className="guided-primary" type="button" disabled={!selected.length} onClick={() => onNext(selected)}>Continue</button>
      </div>
      {alternatives && <div className="guided-survey-alternatives">
        {alternatives.map(({ id, label }) => (
          <button className="guided-text" key={id} type="button" onClick={() => onAlternative(id)}>{label}</button>
        ))}
      </div>}
    </>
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
  const [visit] = useState(() => guideVisits.get(visitKey) ?? {
    tracking: createShowerGuideTracker(capture, { previous: entry?.tracking }),
    draft: entry?.draft ?? {
      intent: incomingKit && new URLSearchParams(search).get('gift') === '1' ? 'gift' : null,
      answers: { problems: [], outcomes: [] },
      activeBenefit: null,
    },
  });
  const [draft, setDraft] = useState(visit.draft);
  const { intent, answers, activeBenefit } = draft;
  const { tracking } = visit;
  const depth = entry?.depth ?? 0;
  const restoredScreen = { age: 'benefits', welcome: 'kit' }[entry?.screen] ?? entry?.screen;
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
  const gift = intent === 'gift';
  const canGoBack = depth > 0 || (incomingKit && screen !== 'intro');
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
    guideVisits.set(visitKey, { draft, tracking });
  }, [draft, tracking, visitKey]);

  useEffect(() => {
    tracking.viewed();
  }, [tracking]);

  useEffect(() => {
    if (screen !== 'intro') {
      tracking.stepViewed(screen);
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [screen, tracking]);

  function updateDraft(changes) {
    setDraft((current) => ({ ...current, ...changes }));
  }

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

  function startGuide() {
    tracking.started();
    go('intent');
  }

  function openIntro(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (screen === 'intro') jumpTop();
    else go('intro');
  }

  function chooseIntent(value) {
    if (value !== intent) updateDraft({ intent: value, answers: { problems: [], outcomes: [] }, activeBenefit: value === 'gift' ? 'weekly' : null });
    tracking.answered('intent', [value]);
    go(value === 'gift' ? 'benefits' : 'problems');
  }

  function submitAnswers(selected, alternative = false) {
    updateDraft({ answers: { ...answers, [screen]: alternative ? [] : selected }, activeBenefit: null });
    tracking.answered(screen, selected);
    go(screen === 'problems' ? 'outcomes' : 'benefits');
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
      // entry's choices available when the shopper returns to it.
      const history = window.history;
      try {
        history.replaceState({ ...history.state, usr: { ...state, showerGuide: {
          visitKey, screen, kitId: kit?.id, depth, draft, tracking: tracking.snapshot(),
        } } }, '');
      } catch { /* The kit and checkout still open. */ }
    }
    const checkoutState = {
      ...BUY_FROM_SITE,
      guidedCheckout: { kit: item.id, attribution },
    };
    if (!showWelcome) {
      buyClick(event, navigate, destination, item.id, checkoutState);
      return;
    }
    trackAddToCart(item.id, attribution);
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(destination, { state: checkoutState });
  }

  function buyLink(item, className) {
    const destination = buyHref(item);
    return <a key={item.id} className={className} href={destination} data-buy-cta={destination} onClick={(event) => shopKit(event, destination, item)}>Buy {item.name}</a>;
  }

  function recommendationActions() {
    return (
      <>
        {buyLink(ritual, 'guided-primary')}
        <button className="guided-secondary" type="button" onClick={() => go('kits')}>Explore kits · from <PriceComparison {...kitDisplayPrice(ground, promo)} /></button>
      </>
    );
  }

  function guideStartActions() {
    return (
      <>
        <button className="guided-primary" type="button" onClick={startGuide}>Find the right kit</button>
        <button className="guided-secondary" type="button" onClick={() => go('kits')}>Compare kits</button>
      </>
    );
  }

  function ritualActions(placement) {
    return (
      <>
        <button className="guided-primary" type="button" onClick={() => {
          capture('hero_cta_clicked', { variant: 'guided_ritual', kit: ritual.id, placement });
          viewKit(ritual);
        }}>See what’s in RITUAL</button>
        <button className="guided-secondary" type="button" onClick={() => go('kits')}>Compare kits</button>
      </>
    );
  }

  function scrollActions() {
    if (screen === 'kit') return buyLink(kit, 'guided-primary');
    if (screen === 'kits') return [buyLink(ritual, 'guided-primary'), buyLink(ground, 'guided-secondary')];
    if (screen === 'benefits') return recommendationActions();
    if (screen === 'intro') return ritualActions('sticky');
    if (screen === 'products') return guideStartActions();
    return <button className="guided-primary" type="button" onClick={() => go('kits')}>Compare kits</button>;
  }

  useEffect(() => {
    if (incomingKit) trackKitViewed(incomingKit);
  }, [incomingKit, trackKitViewed]);

  const matchedBenefits = [
    ...SURVEY.problems.choices.filter(({ id }) => answers.problems.includes(id)).map(({ benefit }) => benefit),
    ...SURVEY.outcomes.choices.filter(({ id }) => answers.outcomes.includes(id)).map(({ benefit }) => benefit),
  ];
  const benefit = BENEFITS[activeBenefit ?? matchedBenefits[0] ?? 'wash'];
  const ritualPrice = kitDisplayPrice(ritual, promo);

  return (
    <div className={`guided-page${showScrollActions ? ' guided-page-with-actions' : ''}`}>
      <Nav links={nav} ctaText="Choose your kit" ctaAction={() => go('kits')} wordmarkHref={href('/')} onWordmarkClick={openIntro} />
      <main className="guided-main" data-track="guided-shower">
        {canGoBack && <div className="guided-controls"><button className="guided-text" type="button" onClick={goBack}>‹ Back</button></div>}
        <div className={hasSharedContent ? undefined : `guided-screen guided-screen-${screen}`}>
          {screen === 'intro' && (
            <>
              <ShowerHero headingRef={headingRef} actionsRef={actionsRef} shopRitual>
                {ritualActions('hero')}
              </ShowerHero>
              <section className="guided-why" aria-labelledby="guided-why-heading">
                <h2 id="guided-why-heading">Why it works</h2>
                <p className="guided-why-intro">A 10-minute daily routine with a step-by-step guide in the box.</p>
                <ShowerBenefits />
                <div className="guided-actions">
                  <button className="guided-text" type="button" onClick={startGuide}>Find the right kit</button>
                </div>
              </section>
              <PressStrip />
              <ProductLineup onExplore={openProducts} />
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
                {guideStartActions()}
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
          {screen === 'intent' && (
            <>
              <p className="guided-step">
                <span>Step 1 of 3</span>{' '}
                <span className="guided-step-time">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  About 30 seconds to find your kit
                </span>
              </p>
              <h1 ref={headingRef} tabIndex={-1}>{INTENT_QUESTION}</h1>
              <div className="guided-intent">
                <button className="guided-option" type="button" onClick={() => chooseIntent('self')}>
                  <img src="/products/kit/model-back@600.webp" alt="" width="600" height="899" /><span>{INTENT_LABELS.self}</span>
                </button>
                <button className="guided-option" type="button" onClick={() => chooseIntent('gift')}>
                  <img src="/products/kit/holding-box@600.webp" alt="" width="600" height="750" /><span>{INTENT_LABELS.gift}</span>
                </button>
              </div>
            </>
          )}
          {SURVEY[screen] && (
            <SurveyQuestion
              question={SURVEY[screen]} headingRef={headingRef} gift={gift} selected={answers[screen]}
              onChange={(selected) => updateDraft({ answers: { ...answers, [screen]: selected } })}
              onNext={submitAnswers}
              alternatives={screen === 'problems' ? BARRIER_ALTERNATIVES[intent] : undefined}
              onAlternative={(id) => submitAnswers([id], true)}
            />
          )}
          {screen === 'benefits' && (
            <>
              <div className="guided-recommendation">
                <div className="guided-recommendation-copy">
                  <h1 ref={headingRef} tabIndex={-1}>{gift ? 'Give them a better shower.' : 'Step out clean and confident.'}</h1>
                  <p><strong>We recommend RITUAL.</strong> {gift
                    ? 'Our award-winning shower kit comes boxed with a step-by-step guide and a weekly reset with Moroccan clay and organic argan oil.'
                    : 'It finishes your weekly clay reset with organic Moroccan argan oil to help skin hold on to moisture.'}</p>
                </div>
                {gift ? <KitPhoto kit={ritual} showAward={false} /> : (
                  <img className="guided-recommendation-photo" src={RITUAL_OUTCOME_PORTRAIT} alt="Man holding SOLUM Organic Argan Body Oil with its dropper" width="1200" height="1799" />
                )}
                <div className="guided-recommendation-next">
                  <div className="guided-recommendation-proof">
                    <p className="guided-recommendation-price">RITUAL · <PriceComparison {...ritualPrice} /></p>
                    <AwardProof compact />
                  </div>
                  <WelcomeOffer prominent />
                  <div className="guided-actions" ref={actionsRef}>
                    {recommendationActions()}
                  </div>
                </div>
              </div>
              <details className="guided-routine" onToggle={(event) => { if (event.currentTarget.open) trackKitViewed(ritual); }}>
                <summary>What’s in the box</summary>
                <div className="guided-split">
                  <KitPhoto kit={ritual} showAward={false} />
                  <ProductDetails numbers={ritual.productNums} />
                </div>
              </details>
              <h2 className="guided-recommendation-heading">How SOLUM helps</h2>
              <div className="guided-benefit-options" role="group" aria-label="Shower benefits">
                {Object.entries(BENEFITS).map(([key, item]) => (
                  <button className="guided-option" type="button" key={key} aria-pressed={benefit === item} onClick={() => updateDraft({ activeBenefit: key })}>
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="guided-split guided-benefit">
                <figure><img src={benefit.image} alt={benefit.alt} /></figure>
                <div aria-live="polite">
                  <h2>{benefit.title}</h2>
                  <p>{benefit.copy}</p>
                  <ProductDetails numbers={benefit.products} />
                  {benefit.quote && <ExpertQuote>{benefit.quote}</ExpertQuote>}
                </div>
              </div>
              <div className="guided-actions">
                <button className="guided-text" type="button" onClick={openWhy}>Why SOLUM</button>
              </div>
              <FilmDisclosure type="ritual" />
            </>
          )}
          {screen === 'kits' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>{gift ? 'Find their shower kit' : 'Compare the shower kits'}</h1>
              <p>{gift
                ? 'Give them a guided 10-minute shower for a scalp-to-toe clean, softer-feeling skin and a spa-style weekly reset at home.'
                : 'Both kits include a guided daily shower and a spa-style weekly reset with Moroccan clay.'}</p>
              <WelcomeOffer prominent />
              <MiniPress />
              <div className="guided-kits">
                {[ritual, ground].map((item) => {
                  const prices = kitDisplayPrice(item, promo);
                  return (
                    <article key={item.id}>
                      <div>
                        <p className="guided-note">{item.id === 'ritual' ? 'Our recommendation' : 'The essentials'}</p>
                        <h2>{item.name} · <PriceComparison {...prices} /></h2>
                        <p>{KIT_SUMMARIES[item.id]}</p>
                        <div className="guided-actions" ref={item.id === 'ritual' ? actionsRef : undefined}>
                          {buyLink(item, item.id === 'ritual' ? 'guided-primary' : 'guided-secondary')}
                          <button className="guided-text" type="button" onClick={() => viewKit(item)}>View {item.name} kit</button>
                        </div>
                      </div>
                      <KitPhoto kit={item} />
                    </article>
                  );
                })}
              </div>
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
        </footer>
        {showScrollActions && <div className="guided-scroll-actions" role="group" aria-label="Quick kit actions">
          <div>{scrollActions()}</div>
        </div>}
      </main>
    </div>
  );
}
