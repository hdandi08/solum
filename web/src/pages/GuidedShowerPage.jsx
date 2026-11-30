import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AwardProof from '../components/AwardProof.jsx';
import Nav from '../components/Nav.jsx';
import ProductPhotoSwitcher from '../components/ProductPhotoSwitcher.jsx';
import { ARGAN_QUOTE, BENEFITS, KIT_SUMMARIES, SURVEY } from '../data/guidedShower.js';
import { KITS } from '../data/kits.js';
import { PRESS } from '../data/press.js';
import { PRODUCTS } from '../data/products.js';
import { RITUALS } from '../data/ritualVideo.js';
import { capture } from '../lib/analytics.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { jumpTop } from '../lib/scroll.js';
import { ESQUIRE_AWARD_URL } from '../seo/metadata.js';
import './GuidedShowerPage.css';

const UnboxingFilm = lazy(() => import('../components/UnboxingFilm.jsx'));
const RitualVideoSelector = lazy(() => import('../components/ritual/RitualVideoSelector.jsx'));

const T3 = PRESS.find((publication) => publication.name === 'T3');
const availableKits = KITS.filter((kit) => kit.id in KIT_SUMMARIES);
const [ground, ritual] = availableKits;
const productByNumber = Object.fromEntries(PRODUCTS.map((product) => [product.num, product]));

function PressStrip() {
  return (
    <aside className="guided-press" aria-label="Awards and press">
      <a href={ESQUIRE_AWARD_URL} target="_blank" rel="noreferrer" className="guided-esquire">
        <img src="/press/esquire-logo.svg" alt="Esquire" width="783" height="116" />
        <span>RITUAL · Best Grooming Kit 2026</span>
      </a>
      <a href={T3.url} target="_blank" rel="noreferrer" className="guided-t3">
        <img src={T3.logo} alt="T3" width="40" height="16" />
        <span>Featured in T3</span>
      </a>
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

function KitPhoto({ kit, hero = false }) {
  return (
    <figure className={`guided-kit-photo${hero ? ' guided-hero-photo' : ''}`}>
      <div>
        <img
          src={kit.image}
          srcSet={`${kit.image.replace('.webp', '@600.webp')} 600w, ${kit.image} 1600w`}
          sizes={hero ? '(max-width: 670px) 100vw, 50vw' : '(max-width: 540px) 100vw, 50vw'}
          alt={`Inside the SOLUM ${kit.name} box with all included products and tools`}
          loading={hero ? 'eager' : 'lazy'}
          fetchPriority={hero ? 'high' : undefined}
        />
        {kit.id === 'ritual' && <AwardProof sealOnly />}
      </div>
      {hero && <figcaption>Inside RITUAL · Shower kits from £{ground.firstBoxPrice}</figcaption>}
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

function SurveyQuestion({ question, headingRef, gift, selected, onChange, onNext, onUnknown }) {
  const { step, choices, giftQuestion } = question;
  const all = selected.length === choices.length;
  return (
    <>
      <p className="guided-step">Question {step} of 3</p>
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
      {gift && step === 2 && <button className="guided-text" type="button" onClick={onUnknown}>I’m not sure about their routine</button>}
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

function KitDetails({ kit, gift, headingRef, href, onShop }) {
  const isRitual = kit.id === 'ritual';
  const images = [
    { label: 'Inside the box', src: kit.image, srcSet: `${kit.image.replace('.webp', '@600.webp')} 600w, ${kit.image} 1600w`, alt: `Open SOLUM ${kit.name} kit with all products and tools`, width: 1600, height: 2000 },
    { label: 'The outside', src: '/products/kit/outer-box.webp', srcSet: '/products/kit/outer-box@600.webp 600w, /products/kit/outer-box.webp 1600w', alt: 'Closed black SOLUM box with blue edging', width: 1600, height: 1067 },
  ];
  return (
    <div className="guided-kit-details">
      <div className="guided-kit-intro">
        <h1 ref={headingRef} tabIndex={-1}>{kit.name} · £{kit.firstBoxPrice}</h1>
        <p>{KIT_SUMMARIES[kit.id]}</p>
        <p className="guided-note">One-time purchase · {kit.productNums.length} products and tools · QR guide included</p>
        <a className="guided-primary" href={href('/buy', { kit: kit.id })} onClick={onShop}>Shop {kit.name} · £{kit.firstBoxPrice}</a>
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
  const { search } = useLocation();
  const href = (pathname, options) => guidedDestination(pathname, search, options);
  const [screens, setScreens] = useState(['intro']);
  const [intent, setIntent] = useState(null);
  const [answers, setAnswers] = useState({ problems: [], outcomes: [] });
  const [activeBenefit, setActiveBenefit] = useState(null);
  const [kit, setKit] = useState(null);
  const headingRef = useRef(null);
  const viewed = useRef(false);
  const screen = screens.at(-1);
  const gift = intent === 'gift';
  const nav = [
    [href('/full', { hash: '#what' }), 'Why SOLUM'], [href('/full', { hash: '#products' }), 'Products'],
    [href('/ritual'), 'The Ritual'], [href('/guide'), 'Guide'], [href('/awards'), 'Awards & Press'], [href('/contact'), 'Contact'],
  ];

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    capture('shower_guide_viewed', { variant: 'guided' });
  }, []);

  useEffect(() => {
    if (screen !== 'intro') {
      jumpTop();
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [screen]);

  function go(next) {
    setScreens((history) => [...history, next]);
  }

  function chooseIntent(value) {
    if (value !== intent) {
      setAnswers({ problems: [], outcomes: [] });
      setActiveBenefit(null);
    }
    setIntent(value);
    capture('shower_guide_answered', { question: 'intent', intent: value });
    go('problems');
  }

  function submitAnswers(selected, unsure = false) {
    setAnswers({ ...answers, [screen]: selected });
    setActiveBenefit(null);
    capture('shower_guide_answered', { question: screen, intent, answers: selected, ...(unsure ? { unsure: true } : {}) });
    go(screen === 'problems' ? 'outcomes' : 'benefits');
  }

  function trackExit(destination) {
    capture('shower_guide_exit', { step: screen, intent, destination, ...(destination === 'buy' && kit ? { kit: kit.id } : {}) });
  }

  const relevantBenefits = [...new Set([
    ...SURVEY.problems.choices.filter(({ id }) => answers.problems.includes(id)).map(({ benefit }) => benefit),
    ...SURVEY.outcomes.choices.filter(({ id }) => answers.outcomes.includes(id)).map(({ benefit }) => benefit),
    'guide', 'weekly',
  ])];
  const benefit = BENEFITS[activeBenefit ?? relevantBenefits[0]];

  return (
    <div className="guided-page">
      <Nav links={nav} ctaText="Shop kits" ctaHref={href('/buy')} wordmarkHref={href('/')} />
      <main className="guided-main" data-track="guided-shower">
        <PressStrip />
        <div className="guided-controls">
          {screens.length > 1 && <button className="guided-text" type="button" onClick={() => setScreens((history) => history.slice(0, -1))}>‹ Back</button>}
          <a className="guided-text guided-browse" href={href('/full')} onClick={() => trackExit('full')}>Browse full site</a>
        </div>
        <div className={`guided-screen guided-screen-${screen}`}>
          {screen === 'intro' && (
            <div className="guided-split guided-hero">
              <div className="guided-hero-copy">
                <h1 ref={headingRef} tabIndex={-1}>Showered this morning. Still feel clean by lunch?</h1>
                <h2>A guided 10-minute shower, from scalp to toe.</h2>
                <p>Our award-winning kit includes sulphate-free body wash, tools for the spots you miss and fast-absorbing lotion.</p>
                <p className="guided-scent"><strong>Cedarwood + Vetiver</strong> · Warm, woody and earthy.</p>
                <div className="guided-actions">
                  <button className="guided-primary" type="button" onClick={() => { capture('shower_guide_started'); go('intent'); }}>Find the right kit</button>
                  <button className="guided-secondary" type="button" onClick={() => go('kits')}>See the kits</button>
                </div>
              </div>
              <KitPhoto kit={ritual} hero />
            </div>
          )}
          {screen === 'intent' && (
            <>
              <p className="guided-step">Question 1 of 3</p>
              <h1 ref={headingRef} tabIndex={-1}>Who are you shopping for?</h1>
              <div className="guided-intent">
                <button className="guided-option" type="button" onClick={() => chooseIntent('self')}>
                  <img src="/products/kit/daily-original-collage@900.webp" alt="" /><span>For myself</span>
                </button>
                <button className="guided-option" type="button" onClick={() => chooseIntent('gift')}>
                  <img src="/products/kit/holding-box@600.webp" alt="" /><span>As a gift</span>
                </button>
              </div>
            </>
          )}
          {SURVEY[screen] && (
            <SurveyQuestion
              question={SURVEY[screen]} headingRef={headingRef} gift={gift} selected={answers[screen]}
              onChange={(selected) => setAnswers({ ...answers, [screen]: selected })}
              onNext={submitAnswers} onUnknown={() => submitAnswers([], true)}
            />
          )}
          {screen === 'benefits' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>How SOLUM helps</h1>
              <div className="guided-benefit-options" role="group" aria-label="Shower benefits">
                {relevantBenefits.map((key) => (
                  <button className="guided-option" type="button" key={key} aria-pressed={benefit === BENEFITS[key]} onClick={() => setActiveBenefit(key)}>
                    {BENEFITS[key].label}
                  </button>
                ))}
              </div>
              <div className="guided-split guided-benefit">
                <figure><img src={benefit.image} alt={benefit.alt} /></figure>
                <div aria-live="polite">
                  <h2>{benefit.title}</h2>
                  <p>{benefit.copy}</p>
                  <ProductLinks numbers={benefit.products} href={href} />
                  <ExpertQuote>{benefit.quote}</ExpertQuote>
                </div>
              </div>
              <div className="guided-actions">
                <button className="guided-primary" type="button" onClick={() => go('kits')}>See the kits</button>
                <a className="guided-text" href={href('/full', { hash: '#what' })} onClick={() => trackExit('why_solum')}>Why SOLUM</a>
              </div>
              <FilmDisclosure type="ritual" />
            </>
          )}
          {screen === 'kits' && (
            <>
              <h1 ref={headingRef} tabIndex={-1}>{gift ? 'Compare the gift kits' : 'Compare the shower kits'}</h1>
              <p>Both kits include a guided daily shower and a spa-style weekly reset with Moroccan clay.</p>
              <div className="guided-kits">
                {availableKits.map((item) => (
                  <article key={item.id}>
                    <KitPhoto kit={item} />
                    <div>
                      <h2>{item.name} · £{item.firstBoxPrice}</h2>
                      <p>{KIT_SUMMARIES[item.id]}</p>
                      <button className="guided-primary" type="button" onClick={() => { setKit(item); go('kit'); capture('shower_guide_kit_viewed', { kit: item.id, intent }); }}>
                        View {item.name} kit
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              <FilmDisclosure type="unboxing" />
            </>
          )}
          {screen === 'kit' && <KitDetails kit={kit} gift={gift} headingRef={headingRef} href={href} onShop={() => trackExit('buy')} />}
        </div>
      </main>
    </div>
  );
}
