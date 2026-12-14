import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { offerActive, DELIVERY_OFFER } from '../lib/offer.js';
import { WELCOME_PROMO_CODE } from '../lib/metaPromo.js';
import { useMetaPromo } from './metaPromo/metaPromoContext.js';

const CSS = `
.offerbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 200;
  height: var(--offerbar-h);
  box-sizing: border-box;
  background: #08090b;
  border-bottom: 1px solid rgba(240,236,226,0.07);
  color: rgba(240,236,226,0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 44px;
  font-family: 'Barlow Condensed', sans-serif;
}
.offerbar-text {
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 1.5px;
  text-transform: uppercase;
}
.offerbar-text .save { color: #4a8fc7; font-weight: 600; }
.offerbar-text .sep { color: rgba(240,236,226,0.22); margin: 0 7px; }
.offerbar-welcome {
  gap: clamp(5px, 2vw, 18px);
  padding: 0 10px;
  background: var(--bdim);
  color: var(--bone);
  font-size: clamp(14px, 3.5vw, 17px);
  line-height: 1.15;
  z-index: 201;
}
.offerbar-action {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 4px;
  color: var(--bone);
  background: transparent;
  border: 0;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.offerbar-action:focus-visible { outline: 2px solid var(--bone); outline-offset: -3px; }
.offerbar-action:disabled { opacity: .6; cursor: default; }
.offerbar-dismiss {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: rgba(240,236,226,0.35);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  padding: 4px;
}
.offerbar-dismiss:hover { color: rgba(240,236,226,0.85); }
@media (max-width: 600px) {
  .offerbar:not(.offerbar-welcome) { padding: 0 34px; }
  .offerbar-text { font-size: 11px; letter-spacing: 0.8px; }
}
`;

const DISMISS_KEY = 'offerbar_dismissed';

export default function OfferBar() {
  const { pathname } = useLocation();
  const { welcome, promo, publicWelcomeAvailable, sharedOffer, canEnterCode, offerControlsBlocked, reopen, submitClaim } = useMetaPromo();
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const welcomeRoute = ['/', '/full', '/buy', '/products', '/gift', '/guide', '/ritual', '/awards'].includes(pathname)
    || /^\/(product|guide)\//.test(pathname);
  const showWelcome = welcome && welcomeRoute;
  const [dismissed, setDismissed] = useState(
    () => typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DISMISS_KEY) === '1'
  );

  // Not on /creators (customer promo is off-context on the creator page), and
  // only while the offer is active + not dismissed. Kept as one condition so no
  // hook below is skipped (Rules of Hooks: OfferBar is a persistent instance).
  const showDelivery = pathname !== '/creators' && offerActive() && !dismissed;
  const show = showWelcome || showDelivery;

  // Reserve space for the fixed bar (shifts nav + content down) only while it
  // is actually shown, so dismissing it collapses the space and leaves no gap.
  useEffect(() => {
    if (!show) return;
    document.body.classList.add('has-offerbar');
    if (showWelcome) document.body.classList.add('has-welcome-offerbar');
    return () => document.body.classList.remove('has-offerbar', 'has-welcome-offerbar');
  }, [show, showWelcome]);

  async function applyWelcome() {
    setError('');
    setApplying(true);
    try {
      await submitClaim({ code: WELCOME_PROMO_CODE });
    } catch {
      setError('Code couldn’t be applied.');
    } finally {
      setApplying(false);
    }
  }

  if (showWelcome) {
    let notice = publicWelcomeAvailable ? '10% off products' : 'Have a discount code?';
    if (sharedOffer) notice = sharedOffer.pending ? 'Checking offer…' : sharedOffer.retryable ? 'Couldn’t check your offer' : 'Offer unavailable';
    if (promo?.valid) notice = `${promo.discount_percent}% product discount applied`;
    else if (error) notice = error;
    return (
      <div className="offerbar offerbar-welcome" role="region" aria-label="Storefront offers">
        <style>{CSS}</style>
        <span role="status">{notice}</span>
        {canEnterCode && (
          <button className="offerbar-action" type="button" disabled={applying || offerControlsBlocked}
            onClick={publicWelcomeAvailable ? applyWelcome : () => reopen({ useCode: true })}>
            {applying ? 'Applying…' : publicWelcomeAvailable ? `Apply ${WELCOME_PROMO_CODE}` : 'Enter code'}
          </button>
        )}
      </div>
    );
  }

  if (!show) return null;

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
    setDismissed(true);
  };

  return (
    <div className="offerbar" role="region" aria-label="Delivery offer">
      <style>{CSS}</style>
      <span className="offerbar-text">
        Free UK Delivery <span className="sep">·</span> <span className="save">Save {DELIVERY_OFFER.value}</span> <span className="sep">·</span> Limited time
      </span>
      <button className="offerbar-dismiss" onClick={dismiss} aria-label="Dismiss offer">×</button>
    </div>
  );
}
