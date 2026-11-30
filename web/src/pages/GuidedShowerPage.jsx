import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AwardProof from '../components/AwardProof.jsx';
import Nav from '../components/Nav.jsx';
import WelcomeOffer from '../components/metaPromo/WelcomeOffer.jsx';
import GuidedWelcomeStep from '../components/metaPromo/GuidedWelcomeStep.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import ProductPhotoSwitcher from '../components/ProductPhotoSwitcher.jsx';
import { TruckIcon } from '../components/TrustBar.jsx';
import { AGE_RANGES, ARGAN_QUOTE, BARRIER_ALTERNATIVES, BENEFITS, INTENT_LABELS, INTENT_QUESTION, KIT_SUMMARIES, SURVEY } from '../data/guidedShower.js';
import { KITS } from '../data/kits.js';
import { PRESS } from '../data/press.js';
import { PRODUCTS } from '../data/products.js';
import { RITUALS } from '../data/ritualVideo.js';
import { capture, fbViewContent, ttqViewContent } from '../lib/analytics.js';
import { buyClick } from '../lib/addToCartTracker.js';
import { BUY_FROM_SITE } from '../lib/buyLanding.js';
import { guidedDestination, guidedWelcomeKitDestination } from '../lib/guidedLanding.js';
import { kitOrder } from '../lib/kitOrder.js';
import { jumpTop } from '../lib/scroll.js';
import { createShowerGuideTracker } from '../lib/showerGuideTracking.js';
import { markGuidedKitViewed } from '../lib/qualifiedVisitTracker.js';
import { ESQUIRE_AWARD_URL } from '../seo/metadata.js';
import './GuidedShowerPage.css';

const UnboxingFilm = lazy(() => import('../components/UnboxingFilm.jsx'));
const RitualVideoSelector = lazy(() => import('../components/ritual/RitualVideoSelector.jsx'));

const publications = [
  { name: 'Esquire', logo: '/press/esquire-logo.svg', url: ESQUIRE_AWARD_URL, caption: 'RITUAL · Best Grooming Kit 2026' },
  ...PRESS.filter(({ tier }) => tier === 'lead'),
  ...PRESS.filter(({ tier }) => tier !== 'lead'),
];
const availableKits = KITS.filter((kit) => kit.id in KIT_SUMMARIES);
const [ground, ritual] = availableKits;
const productByNumber = Object.fromEntries(PRODUCTS.map((product) => [product.num, product]));

function EsquireAward() {
  return (
    <a href={ESQUIRE_AWARD_URL} target="_blank" rel="noreferrer" className="guided-esquire">
      <img src="/press/esquire-logo.svg" alt="Esquire" width="783" height="116" />
      <span>RITUAL · Best Grooming Kit 2026</span>
    </a>
  );
}

function PressStrip() {
  const [paused, setPaused] = useState(false);
  return (
    <aside className="guided-press" aria-label="In the press">
      <div className="guided-press-header">
        <h2>In the press</h2>
        <button className="guided-text guided-press-toggle" type="button" onClick={() => setPaused(!paused)}>
          {paused ? 'Play press strip' : 'Pause press strip'}
        </button>
      </div>
      <div className={`guided-press-window${paused ? ' guided-press-paused' : ''}`}>
        <div className="guided-press-track">
          {[false, true].map((duplicate) => (
            <ul key={String(duplicate)} className="guided-press-group" aria-hidden={duplicate || undefined} inert={duplicate || undefined}>
              {publications.map(({ name, logo, checkoutLogo, quote, caption, url }) => {
                const Tag = duplicate ? 'div' : 'a';
                return (
                  <li key={name}>
                    <Tag className="guided-press-item" {...(duplicate ? {} : { href: url, target: '_blank', rel: 'noreferrer' })}>
                      <img className={name === 'Esquire' ? 'guided-press-esquire' : undefined} src={logo ?? checkoutLogo} alt={duplicate ? '' : name} width="112" height="40" loading="lazy" />
                      <span>{caption ?? `“${quote}”`}</span>
                    </Tag>
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      </div>
    </aside>
  );
}

function ExpertQuote({ children }) {
  return (
    <figure className="guided-quote">
      <blockquote>“{children}”</blockquote>
      <figcaption>Dr Adil Sheraz, consultant dermatologist</figcaption>
    </figure>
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

function KitPhoto({ kit, hero = false }) {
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
      {hero && <figcaption>Inside {kit.name} · £{kit.firstBoxPrice}</figcaption>}
    </figure>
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
      <p className="guided-step">Step {step} of 4</p>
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

function ProductLinks({ numbers, href }) {
  return (
    <ul className="guided-product-links">
      {numbers.map((number) => {
        const product = productByNumber[number];
        return <li key={number}><a href={href(`/product/${product.slug}`)}><span>{number}</span> {product.name}</a></li>;
      })}
    </ul>
  );
}

function kitPrice(kit, promo) {
  if (!promo?.valid) return `£${kit.firstBoxPrice}`;
  return `£${(kitOrder([{ kit_id: kit.id, quantity: 1 }], promo).amountPence / 100).toFixed(2)}`;
}

function KitDetails({ kit, gift, headingRef, href, onShop }) {
  const { promo } = useMetaPromo();
  const price = kitPrice(kit, promo);
  const isRitual = kit.id === 'ritual';
  const buyHref = href('/buy', { kit: kit.id });
  const images = [
    { label: 'Inside the box', src: kit.image, srcSet: `${kit.image.replace('.webp', '@600.webp')} 600w, ${kit.image} 1600w`, alt: `Open SOLUM ${kit.name} kit with all products and tools`, width: 1600, height: 2000 },
    { label: 'The outside', src: '/products/kit/outer-box.webp', srcSet: '/products/kit/outer-box@600.webp 600w, /products/kit/outer-box.webp 1600w', alt: 'Closed black SOLUM box with blue edging', width: 1600, height: 1067 },
  ];
  return (
    <div className="guided-kit-details">
      <div className="guided-kit-intro">
        <h1 ref={headingRef} tabIndex={-1}>{kit.name} · {price}</h1>
        <p>{KIT_SUMMARIES[kit.id]}</p>
        <p className="guided-note">One-time purchase · {kit.productNums.length} products and tools · QR guide included</p>
        <a className="guided-primary" href={buyHref} onClick={(event) => onShop(event, buyHref)}>Shop {kit.name} · {price}</a>
        <WelcomeOffer />
      </div>
      <div className="guided-split">
        <div>
          <ProductPhotoSwitcher label={`View the ${kit.name} box`} images={images} caption={gift ? 'The SOLUM box they’ll open.' : 'Your products and tools come together in the SOLUM box.'} />
          <FilmDisclosure type="unboxing" />
        </div>
        <div>
          <h2>Everything in the box</h2>
          <ProductLinks numbers={kit.productNums} href={href} />
          {isRitual && <ExpertQuote>{ARGAN_QUOTE}</ExpertQuote>}
          <details className="guided-routine">
            <summary>See the daily and weekly steps</summary>
            <h3>Daily · 10 minutes</h3>
            <ol>{RITUALS.daily.products.map(({ num, name }) => <li key={num}>{name}</li>)}</ol>
            <h3>Weekly · 22 minutes</h3>
            <ol>{RITUALS.weekly.products.filter(({ num }) => kit.productNums.includes(num)).map(({ num, name }) => <li key={num}>{name}</li>)}</ol>
            <a href={href('/ritual')}>Open the full ritual guide</a>
          </details>
        </div>
      </div>
    </div>
  );
}

export default function GuidedShowerPage() {
  const { promo, welcome, welcomeAvailable } = useMetaPromo();
  const previewWelcome = import.meta.env.DEV && !welcome;
  const { search } = useLocation();
  const navigate = useNavigate();
  const href = (pathname, options) => guidedDestination(pathname, search, options);
  const [incomingKit] = useState(() => (welcome || previewWelcome)
    ? availableKits.find((item) => item.id === new URLSearchParams(search).get('welcome_kit'))
    : null);
  const [screens, setScreens] = useState(() => incomingKit ? ['intro', 'kits', 'welcome'] : ['intro']);
  const [intent, setIntent] = useState(() => incomingKit && new URLSearchParams(search).get('gift') === '1' ? 'gift' : null);
  const [answers, setAnswers] = useState({ problems: [], outcomes: [] });
  const [activeBenefit, setActiveBenefit] = useState(null);
  const [ageRange, setAgeRange] = useState('');
  const [kit, setKit] = useState(incomingKit);
  const [tracking] = useState(() => createShowerGuideTracker(capture));
  const headingRef = useRef(null);
  const trackedIncomingKit = useRef(false);
  const screen = screens.at(-1);
  const gift = intent === 'gift';
  const nav = [
    [openWhy, 'Why SOLUM'], [href('/full', { hash: '#products' }), 'Products'],
    [href('/ritual'), 'The Ritual'], [href('/guide'), 'Guide'], [href('/awards'), 'Awards & Press'], [href('/contact'), 'Contact'],
  ];

  useEffect(() => {
    tracking.viewed();
  }, [tracking]);

  useEffect(() => {
    if (screen !== 'intro') {
      tracking.stepViewed(screen);
      jumpTop();
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [screen, tracking]);

  function go(next) {
    if (next === 'kits') tracking.compareOpened(screen);
    setScreens((history) => [...history, next]);
  }

  function goBack() {
    setScreens((history) => history.slice(0, -1));
  }

  function openWhy() {
    if (screen !== 'why') go('why');
  }

  function chooseIntent(value) {
    if (value !== intent) {
      setAnswers({ problems: [], outcomes: [] });
      setActiveBenefit(null);
    }
    setIntent(value);
    tracking.answered('intent', [value]);
    go(value === 'gift' ? 'kits' : 'problems');
  }

  function submitAnswers(selected, alternative = false) {
    setAnswers({ ...answers, [screen]: alternative ? [] : selected });
    setActiveBenefit(null);
    tracking.answered(screen, selected);
    go(screen === 'problems' ? 'outcomes' : 'age');
  }

  function chooseAgeRange(value) {
    if (value !== ageRange) {
      setAgeRange(value);
      tracking.ageRangeSelected(value);
    }
    go('benefits');
  }

  function trackExit(destination) {
    tracking.exited(screen, destination);
  }

  function trackKitViewed(item) {
    markGuidedKitViewed();
    if (!tracking.kitViewed(item.id)) return;
    fbViewContent(item.id, item.firstBoxPrice);
    ttqViewContent(item.id, item.name, item.firstBoxPrice);
  }

  function viewKit(item) {
    setKit(item);
    go('kit');
    trackKitViewed(item);
  }

  function shopKit(event, destination, item = kit) {
    trackKitViewed(item);
    tracking.exited(screen, 'buy', item.id);
    buyClick(event, navigate, destination, item.id, {
      ...BUY_FROM_SITE,
      guidedCheckout: { kit: item.id, attribution: tracking.checkoutAttribution() },
    });
  }

  function selectKit(event, destination, item = kit) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      shopKit(event, destination, item);
      return;
    }
    if (!promo?.valid && (welcomeAvailable || previewWelcome)) {
      event.preventDefault();
      setKit(item);
      trackKitViewed(item);
      go('welcome');
      return;
    }
    shopKit(event, destination, item);
  }

  useEffect(() => {
    if (!incomingKit || trackedIncomingKit.current) return;
    trackedIncomingKit.current = true;
    trackKitViewed(incomingKit);
  }, [incomingKit, trackKitViewed]);

  const matchedBenefits = [
    ...SURVEY.problems.choices.filter(({ id }) => answers.problems.includes(id)).map(({ benefit }) => benefit),
    ...SURVEY.outcomes.choices.filter(({ id }) => answers.outcomes.includes(id)).map(({ benefit }) => benefit),
  ];
  const benefit = BENEFITS[activeBenefit ?? matchedBenefits[0] ?? 'wash'];

  return (
    <div className="guided-page">
      <Nav links={nav} ctaText="Choose your kit" ctaAction={() => { if (screen !== 'kits') go('kits'); }} wordmarkHref={href('/')} />
      <main className="guided-main" data-track="guided-shower">
        {screen !== 'intro' && <EsquireAward />}
        <div className="guided-controls">
          {screens.length > 1 && <button className="guided-text" type="button" onClick={goBack}>‹ Back</button>}
          <a className="guided-text guided-browse" href={href('/full')} onClick={() => trackExit('full')}>Browse full site</a>
        </div>
        <div className={`guided-screen guided-screen-${screen}`}>
          {screen === 'intro' && (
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
                    <strong>Kits from £{ground.firstBoxPrice}</strong>
                    <span><TruckIcon className="guided-detail-icon" />Free UK delivery</span>
                  </p>
                  <div className="guided-actions">
                    <button className="guided-primary" type="button" onClick={() => { tracking.started(); go('intent'); }}>Find the right kit</button>
                    <button className="guided-secondary" type="button" onClick={() => go('kits')}>Compare kits</button>
                  </div>
                  <WelcomeOffer />
                </div>
                <KitPhoto kit={ritual} hero />
              </div>
              <ExpertQuote>SOLUM turns the shower into a consistent habit</ExpertQuote>
              <section className="guided-why" aria-labelledby="guided-why-heading">
                <h2 id="guided-why-heading">Why it works</h2>
                <p className="guided-why-intro">A daily shower and weekly reset, designed for men.</p>
                <ShowerBenefits />
              </section>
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
                <button className="guided-primary" type="button" onClick={goBack}>Back to the guide</button>
              </div>
              <FilmDisclosure type="ritual" />
            </>
          )}
          {screen === 'intent' && (
            <>
              <p className="guided-step">Step 1 of 4 · About 30 seconds to find your kit</p>
              <h1 ref={headingRef} tabIndex={-1}>{INTENT_QUESTION}</h1>
              <div className="guided-intent">
                <button className="guided-option" type="button" onClick={() => chooseIntent('self')}>
                  <img src="/products/kit/daily-original-collage@900.webp" alt="" /><span>{INTENT_LABELS.self}</span>
                </button>
                <button className="guided-option" type="button" onClick={() => chooseIntent('gift')}>
                  <img src="/products/kit/holding-box@600.webp" alt="" /><span>{INTENT_LABELS.gift}</span>
                </button>
              </div>
            </>
          )}
          {SURVEY[screen] && (
            <SurveyQuestion
              question={SURVEY[screen]} headingRef={headingRef} gift={gift} selected={answers[screen]}
              onChange={(selected) => setAnswers({ ...answers, [screen]: selected })}
              onNext={submitAnswers}
              alternatives={screen === 'problems' ? BARRIER_ALTERNATIVES[intent] : undefined}
              onAlternative={(id) => submitAnswers([id], true)}
            />
          )}
          {screen === 'age' && (
            <>
              <p className="guided-step">Step 4 of 4</p>
              <h1 ref={headingRef} tabIndex={-1}>What’s your age range?</h1>
              <div className="guided-age-options">
                {Object.entries(AGE_RANGES).map(([id, label]) => (
                  <button className="guided-option" key={id} type="button" aria-pressed={ageRange === id} onClick={() => chooseAgeRange(id)}>{label}</button>
                ))}
              </div>
            </>
          )}
          {screen === 'benefits' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>We recommend RITUAL</h1>
              <p>Our award-winning kit gives you the full daily routine and weekly reset, finished with argan oil.</p>
              <WelcomeOffer prominent />
              <div className="guided-actions">
                <button className="guided-primary" type="button" onClick={() => viewKit(ritual)}>View recommended RITUAL kit</button>
                <button className="guided-secondary" type="button" onClick={() => go('kits')}>Compare kits</button>
              </div>
              <h2 className="guided-recommendation-heading">How SOLUM helps</h2>
              <div className="guided-benefit-options" role="group" aria-label="Shower benefits">
                {Object.entries(BENEFITS).map(([key, item]) => (
                  <button className="guided-option" type="button" key={key} aria-pressed={benefit === item} onClick={() => setActiveBenefit(key)}>
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="guided-split guided-benefit">
                <figure><img src={benefit.image} alt={benefit.alt} /></figure>
                <div aria-live="polite">
                  <h2>{benefit.title}</h2>
                  <p>{benefit.copy}</p>
                  <ProductLinks numbers={benefit.products} href={href} />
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
              <div className="guided-kits">
                {[ritual, ground].map((item) => {
                  const buyHref = href('/buy', { kit: item.id });
                  const price = kitPrice(item, promo);
                  return (
                    <article key={item.id}>
                      <div>
                        <p className="guided-note">{item.id === 'ritual' ? 'Our recommendation' : 'The essentials'}</p>
                        <h2>{item.name} · {price}</h2>
                        <p>{KIT_SUMMARIES[item.id]}</p>
                        <div className="guided-actions">
                          <a className={item.id === 'ritual' ? 'guided-primary' : 'guided-secondary'} href={buyHref} onClick={(event) => selectKit(event, buyHref, item)}>
                            Shop {item.name} · {price}
                          </a>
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
          {screen === 'kit' && <KitDetails kit={kit} gift={gift} headingRef={headingRef} href={href} onShop={selectKit} />}
          {screen === 'welcome' && (
            <GuidedWelcomeStep
              kit={kit}
              price={kitPrice(kit, promo)}
              headingRef={headingRef}
              checkoutHref={href('/buy', { kit: kit.id })}
              onCheckout={(event) => shopKit(event, href('/buy', { kit: kit.id }))}
              previewHref={previewWelcome ? new URL(guidedWelcomeKitDestination(search, kit.id, gift), 'https://dev.d3pa095gzazg3c.amplifyapp.com').href : undefined}
            />
          )}
        </div>
        <PressStrip />
      </main>
    </div>
  );
}
