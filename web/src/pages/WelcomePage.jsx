import { useEffect, useRef } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import GuidedWelcomeStep from '../components/metaPromo/GuidedWelcomeStep.jsx';
import { useMetaPromo } from '../components/metaPromo/metaPromoContext.js';
import SolumWordmark from '../components/SolumWordmark.jsx';
import { KITS } from '../data/kits.js';
import { trackAddToCart } from '../lib/addToCartTracker.js';
import { guidedCheckoutAttribution, navigateToBuy, resolveBuyKit } from '../lib/buyLanding.js';
import { guidedDestination } from '../lib/guidedLanding.js';
import { GIFT_CHECKOUT_PARAMS } from '../lib/landingExperience.js';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import './GuidedShowerPage.css';

export default function WelcomePage() {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const { welcomeAvailable, promo } = useMetaPromo();
  const headingRef = useRef(null);
  const params = new URLSearchParams(search);
  const kit = KITS.find((item) => item.id === resolveBuyKit(params.get('kit')));
  const buyHref = kit && guidedDestination('/buy', search, { kit: kit.id }) + (params.get('source') === 'gift' ? `&${new URLSearchParams(GIFT_CHECKOUT_PARAMS)}` : '');

  useStorefrontScroll();
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, []);

  if (!kit) return <Navigate to="/" replace />;
  if (!welcomeAvailable || promo?.valid) return <Navigate to={buyHref} replace state={state} />;

  function continueToCheckout() {
    trackAddToCart(kit.id, guidedCheckoutAttribution(state, kit.id), { promo });
    navigateToBuy(navigate, buyHref, state ?? {}, { replace: true });
  }

  function skipOffer(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    continueToCheckout();
  }

  return (
    <div className="guided-page guided-welcome-page">
      <header className="guided-welcome-header"><SolumWordmark /></header>
      <main className="guided-main">
        <div className="guided-screen guided-screen-welcome">
          {state?.checkoutEntry === 'site'
            ? <button className="guided-text" type="button" onClick={() => navigate(-1)}>‹ Back to kits</button>
            : <Link className="guided-text" to={guidedDestination('/', search, { hash: '#kits' })}>‹ Back to kits</Link>}
          <GuidedWelcomeStep kit={kit} headingRef={headingRef} checkoutHref={buyHref} onCheckout={skipOffer} onClaimed={continueToCheckout} />
        </div>
      </main>
    </div>
  );
}
