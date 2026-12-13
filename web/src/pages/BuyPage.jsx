import { deliveryService } from '../lib/deliveryService.js';
import { storefrontSectionHref } from '../lib/guidedLanding.js';
import {useMetaPromo} from '../components/metaPromo/metaPromoContext.js';
import {MetaPromoSummary,PromoAvailability} from '../components/metaPromo/MetaPromoProvider.jsx';
import PromoCode from '../components/metaPromo/PromoCode.jsx';
import {promoPaymentFields} from '../lib/metaPromo.js';
import KitQuantityEditor, { KitOrderLines } from '../components/KitQuantityEditor.jsx';
import { multiKitCheckoutEnabled, multiKitEnvironmentAllowed, normalizeKitItems, kitOrder, kitDisplayPrice, changeKitQuantity, paymentKitOrder, kitStockError, saveKitSelection, restoreKitSelection, kitSelectionParam, parseKitSelectionParam } from '../lib/kitOrder.js';
import { deliverySummary } from '../lib/deliverySummary.js';
import { captureCampaignAttribution } from '../lib/campaignAttribution.js';
import { guidedCheckoutAttribution, resolveBuyKit } from '../lib/buyLanding.js';
import { checkoutPaymentReference, rememberPaymentResult, rememberPaymentOrder } from '../lib/purchaseConfirmation.js';
import ReservationTimer, { useReservationDeadline } from '../components/ReservationTimer.jsx';
import {restorePendingPromoAttempt, assertReservationEditable, localiseReservation, canConfirmReservation, withReservationAttempt, clearReservationAttempt, releaseReservation } from '../lib/reservation.js';
import { useState, useEffect, useLayoutEffect, useRef, Fragment } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { stripePromise } from '../lib/stripe.js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { KITS } from '../data/kits.js';
import { PRODUCTS } from '../data/products.js';
import {productLeadPhoto} from '../data/productPhotography.js';
import { offerActive } from '../lib/offer.js';
import { getDispatchDate, estDeliveryDate } from '../lib/dispatch.js';
import { capture, identify, fbViewContent, fbInitiateCheckout, ttqViewContent, ttqAddPaymentInfo, ttqPlaceAnOrder, ttqInitiateCheckout, ttqIdentify, getMetaIds, getTikTokIds } from '../lib/analytics.js';
import { captureAwinAttribution, normalizeCheckoutSource } from '../lib/awinAttribution.js';
import { trackAddToCart } from '../lib/addToCartTracker.js';
import { checkEmailDomain } from '../lib/emailMx.js';
import { readCheckoutInventory, saveStockWaitlist } from '../lib/checkoutStock.js';
import { buildFirstBoxPaymentIntentBody } from '../lib/firstBoxPaymentIntent.js';
import { expressElementsOptions } from '../lib/expressCheckout.js';
import { nextStickyPriceVisibility, shouldShowIabGate } from '../lib/inAppBrowser.js';
import CheckoutNav from '../components/CheckoutNav.jsx';
import ChristmasDeliveryNotice from '../components/ChristmasDeliveryNotice.jsx';
import FounderChat from '../components/FounderChat.jsx';
import BuyIntroduction from '../components/BuyIntroduction.jsx';
import BuyKitConfirmation from '../components/BuyKitConfirmation.jsx';
import KitContentsList from '../components/KitContentsList.jsx';
import PriceComparison from '../components/PriceComparison.jsx';
import ExpressCheckout from '../components/ExpressCheckout.jsx';
import { CheckoutDispatch, ExpressCheckoutConsent, ExpressCheckoutIntro } from '../components/ExpressCheckoutInfo.jsx';
import AlternativeKitOffer from '../components/AlternativeKitOffer.jsx';
import { captureStockEvent } from '../lib/stockAnalytics.js';
import IabCheckoutGate from '../components/IabCheckoutGate.jsx';
import InAppBrowserBanner from '../components/InAppBrowserBanner.jsx';
import { videoFor } from '../data/productMedia.js';
import './checkout/checkout.css';
import { jumpTop } from '../lib/scroll.js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const ANON_KEY     = import.meta.env.VITE_SUPABASE_ANON_KEY;

const MULTI_KIT_ENABLED = multiKitCheckoutEnabled();
const MULTI_KIT_ENVIRONMENT = multiKitEnvironmentAllowed();
const KIT_PRICES = { ground: 65, ritual: 85 };
const BUY_KIT_OUTCOMES = {
  ground: {
    label: 'Clean foundation',
    body: 'Includes the 10-min daily ritual and 22-min weekly deep reset for less odour, smoother skin and a back that is finally cleaned properly.',
    detail: 'Both kits have the 10-min daily and 22-min weekly system. RITUAL adds argan oil and the clay bowl.',
  },
  ritual: {
    label: 'Complete ritual',
    body: 'The same clean foundation, plus fed skin and a stronger-feeling barrier after the clay reset.',
    detail: 'Choose this if you want the weekly oil finish that makes the reset feel complete.',
  },
};

const stripeAppearance = {
  theme: 'night',
  variables: {
    colorPrimary:            '#4A8FC7',
    colorBackground:         '#08090B',
    colorText:               '#F0ECE2',
    colorTextSecondary:      'rgba(168,180,188,0.8)',
    colorDanger:             '#e05c5c',
    colorIconTab:            '#F0ECE2',
    colorIconTabSelected:    '#F0ECE2',
    colorIconTabHover:       '#F0ECE2',
    fontFamily:              '"Barlow Condensed", system-ui, sans-serif',
    fontSizeBase:            '16px',
    borderRadius:            '0px',
    spacingUnit:             '5px',
  },
  rules: {
    '.Input': { border: '1px solid rgba(240,236,226,0.15)', backgroundColor: '#08090B', padding: '14px 16px' },
    '.Input:focus': { border: '1px solid #4A8FC7', boxShadow: 'none', outline: 'none' },
    '.Label': { fontSize: '13px', letterSpacing: '2px', textTransform: 'uppercase', fontWeight: '600', color: 'rgba(168,180,188,0.9)', marginBottom: '7px' },
    '.Tab': { border: '1px solid rgba(240,236,226,0.15)', backgroundColor: '#08090B' },
    '.Tab--selected': { border: '1px solid #4A8FC7', backgroundColor: '#0d1520' },
    '.TabLabel': { color: '#F0ECE2' },
    '.TabLabel--selected': { color: '#F0ECE2' },
  },
};

function isValidUKPhone(raw) {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  const digits  = cleaned.replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return false;
  if (digits.startsWith('44')) return digits.length === 12;
  if (digits.startsWith('0'))  return digits.length === 11;
  return false;
}

// ── Inline CSS — kit selector only (everything else reuses checkout.css) ──────

const CSS = `
.by-intro-direct .by-intro-head{font-size:clamp(28px,3.3vw,38px);font-weight:700;line-height:1.12;text-wrap:balance;}
.by-intro-direct .by-intro-sub{font-size:17px;font-weight:400;color:var(--mist);line-height:1.35;max-width:53ch;text-wrap:balance;}
.by-intro-direct .by-intro-value{font-size:15px;color:var(--blit);margin:6px 0 12px;line-height:1.35;}

.by-intro{margin-bottom:24px;}
.by-intro-eyebrow{font-size:11px;letter-spacing:4px;text-transform:uppercase;color:var(--blit);font-weight:700;display:block;margin-bottom:10px;}
.by-intro-head{font-size:26px;font-weight:600;color:var(--bone);line-height:1.25;margin:0 0 6px;max-width:540px;}
@media(max-width:768px){.by-intro-head{font-size:22px;}}
.by-intro-sub{font-size:15px;font-weight:300;color:var(--stone);line-height:1.5;max-width:520px;margin:0 0 4px;}
.by-intro-reassurance{margin-top:8px;color:rgba(240,236,226,.76);}
.by-intro-reassurance strong{color:var(--bone);font-weight:600;}
.by-express-wrap{margin-bottom:8px;scroll-margin-top:calc(84px + var(--offerbar-h));}
.by-express-slot{position:relative;min-height:48px;}
.by-express-status{margin:0 0 10px;color:var(--stone);font-size:13px;line-height:1.4;}
.by-express-skel{position:absolute;inset:0;height:48px;pointer-events:none;background:linear-gradient(90deg,var(--char) 25%,#232936 50%,var(--char) 75%);background-size:200% 100%;animation:byShimmer 1.2s linear infinite;border-radius:6px;margin-bottom:8px;}
@keyframes byShimmer{to{background-position:-200% 0;}}
.by-card-choice{display:flex;justify-content:flex-end;margin:4px 0 10px;}
.by-card-choice button{min-height:44px;padding:6px 12px;border:1px solid var(--line);border-radius:6px;color:#F0ECE2;background:#181C24;font:inherit;font-size:.875rem;font-weight:600;cursor:pointer;}
.by-card-choice button:focus-visible{outline:2px solid #4A8FC7;outline-offset:3px;}
.by-card-form{scroll-margin-top:calc(84px + var(--offerbar-h));}
.by-card-form .co-step-heading:not(:first-child){margin-top:18px;}
.by-kit-award-label{display:block;font-size:13px;font-weight:600;color:var(--blit);letter-spacing:.3px;margin:4px 0 6px;}
.by-contents-image{display:block;margin:16px 0;color:var(--bone);font-size:14px;}
.by-contents-image img{display:block;width:100%;height:auto;margin-bottom:8px;}
.co-form-trust{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--stone);border:1px solid var(--line);padding:12px 16px;margin:0 0 14px;}
.co-form-trust-line:first-child{color:var(--bone);font-weight:500;}
.co-form-trust a{color:inherit;}
.co-mobile-product-worth{margin-left:auto;color:var(--stone);font-size:12px;white-space:nowrap;}
.co-product-worth{margin-left:auto;color:var(--stone);font-size:13px;white-space:nowrap;}
.co-product-name-wrap{display:flex;flex-direction:column;gap:2px;min-width:0;}
.co-product-outcome{font-size:13px;color:var(--stone);font-weight:300;line-height:1.3;}
.co-mobile-product-outcome{display:block;font-size:13px;color:var(--stone);font-weight:300;line-height:1.3;margin-top:2px;}
.co-worth-total{font-size:14px;color:var(--bone);font-weight:600;border-top:1px solid var(--line);margin-top:10px;padding-top:10px;}
.co-worth-total s{color:var(--mist);font-weight:500;}
.co-price-worth{font-size:20px;font-weight:600;color:var(--mist);}
.by-kit-stock{font-size:13px;font-weight:600;color:var(--blit);margin-top:7px;letter-spacing:.3px;}
.by-kit-cert{font-size:13px;color:var(--stone);font-weight:500;margin-top:5px;}
.by-kit-worth{font-size:15px;font-weight:600;color:var(--mist);text-decoration:line-through;text-decoration-color:rgba(240,236,226,0.5);margin-bottom:2px;}
.by-kit-nextprice{font-size:13px;color:var(--stone);margin-top:3px;}
.by-demo{display:flex;align-items:center;gap:16px;background:var(--char);border:1px solid var(--line);padding:12px;margin:0 0 24px;}
.by-demo-video{width:104px;aspect-ratio:9/16;object-fit:cover;flex-shrink:0;display:block;background:#000;}
.by-demo-head{font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:.1em;color:var(--bone);margin-bottom:6px;}
.by-demo-caption{font-size:14px;font-weight:300;color:var(--mist);line-height:1.5;}
.by-press-proof{display:flex;align-items:center;justify-content:space-between;gap:14px;background:rgba(46,109,164,0.07);border:1px solid rgba(46,109,164,0.26);padding:12px 16px;margin:0 0 12px;color:inherit;text-decoration:none;}
.by-press-proof:hover{border-color:rgba(74,143,199,0.58);background:rgba(46,109,164,0.11);}
.by-press-proof:focus-visible{outline:2px solid var(--blit);outline-offset:3px;}
.by-press-proof-kicker{display:block;font-size:10px;letter-spacing:2.6px;text-transform:uppercase;color:var(--blit);font-weight:700;margin-bottom:3px;}
.by-press-proof-quote{display:block;font-size:14px;color:var(--bone);font-weight:500;line-height:1.35;}
.by-press-proof-arrow{font-family:'Bebas Neue',sans-serif;font-size:20px;color:var(--blit);line-height:1;flex-shrink:0;}
.by-kits{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);margin-bottom:32px;}
@media(max-width:520px){.by-kits{grid-template-columns:1fr;}}
.by-kit{background:var(--black);padding:24px 20px;cursor:pointer;transition:background .15s;}
.by-kit:hover{background:var(--dark);}
.by-kit.selected{background:var(--dark);outline:2px solid var(--blue);}
.by-kit.soldout{opacity:.45;cursor:default;}
.by-kit-badge{font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--blit);font-weight:700;margin-bottom:8px;display:block;}
.by-kit-name{font-family:'Bebas Neue',sans-serif;font-size:30px;letter-spacing:.06em;line-height:1;margin-bottom:4px;color:var(--bone);}
.by-kit-img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;margin-bottom:14px;background:var(--dark);}
.by-kit-outcome{font-size:16px;font-weight:500;color:var(--mist);line-height:1.35;margin-bottom:4px;}
.by-kit-contents{font-size:13px;font-weight:300;color:var(--stone);letter-spacing:.3px;margin-bottom:14px;}
.by-kit-result{font-size:13px;color:var(--stone);font-weight:300;line-height:1.45;margin-bottom:14px;}
.by-kit-mini-ledger{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--line);margin:0 0 16px;}
.by-kit-mini-cell{padding:10px 11px;border-left:1px solid var(--line);}
.by-kit-mini-cell:first-child{border-left:none;}
.by-kit-mini-label{font-size:9px;letter-spacing:2px;text-transform:uppercase;color:var(--blit);font-weight:700;margin-bottom:4px;}
.by-kit-mini-copy{font-size:12px;color:var(--mist);font-weight:300;line-height:1.35;}
.by-kit-mini-copy strong{color:var(--bone);font-weight:600;}
.by-kit-buyrow{display:flex;align-items:center;justify-content:space-between;gap:12px;}
.by-kit-cta{font-family:'Bebas Neue',sans-serif;font-size:17px;letter-spacing:.08em;background:var(--blue);color:#fff;border:none;padding:13px 22px;cursor:pointer;transition:background .15s;}
.by-kit-cta:hover{background:var(--blit);}
.by-kit-price{font-family:'Bebas Neue',sans-serif;font-size:36px;letter-spacing:-1px;line-height:1;color:var(--bone);}
.by-kit-price-label{font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--stone);margin-top:2px;}
.by-kit-soldout-tag{font-size:10px;letter-spacing:3px;text-transform:uppercase;color:var(--stone);margin-top:6px;}
.by-stock-pill{display:inline-flex;align-items:center;gap:8px;margin:12px 0 0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:var(--blit);border:1px solid rgba(46,109,164,0.35);padding:5px 10px;}
.by-stock-dot{width:5px;height:5px;border-radius:50%;background:var(--blit);animation:bydot 2s ease infinite;}
@keyframes bydot{0%,100%{opacity:1;}50%{opacity:.3;}}
@media(min-width:901px){
  .by-intro{margin-bottom:16px;}
  .by-intro-eyebrow{margin-bottom:6px;}
  .by-intro-head{font-size:24px;line-height:1.18;}
  .by-intro-sub{font-size:14px;}
  .by-intro-reassurance{margin-top:4px;}
  .by-kits{margin-bottom:16px;}
  .by-kit{padding:16px;}
  .by-kit-img,.by-kit-result,.by-kit-mini-ledger{display:none;}
  .by-kit-badge{margin-bottom:5px;}
  .by-kit-name{font-size:26px;}
  .by-kit-outcome{font-size:14px;margin-bottom:2px;}
  .by-kit-contents{font-size:12px;margin-bottom:10px;}
  .by-kit-stock{margin-top:0;font-size:11px;}
  .by-kit-price{font-size:32px;}
  .by-kit-cta{padding:10px 16px;}
  .by-demo{display:none;}
  .by-press-proof{display:none;}
  .by-press-proof{padding:10px 12px;margin-bottom:8px;}
  .by-press-proof-kicker{font-size:9px;margin-bottom:2px;}
  .by-press-proof-quote{font-size:13px;}
  .co-form-trust{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 16px;padding:10px 12px;margin-bottom:12px;}
  .co-form-trust-line{font-size:12px;}
  .by-express-consent{margin-top:7px;}
  .by-express-wrap + .co-progress{display:none;}
  .co-progress{margin-bottom:24px;}
}
.by-soldout-page{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);min-height:calc(100vh - 64px);align-items:start;padding-top:64px;}
.by-soldout-left{background:var(--black);padding:48px 40px;}
.by-soldout-right{background:var(--char);padding:48px 40px;display:flex;flex-direction:column;gap:0;}
.by-soldout-badge{display:inline-flex;align-items:center;gap:8px;font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#e05c5c;border:1px solid rgba(224,92,92,0.3);padding:5px 12px;margin-bottom:28px;font-weight:700;}
.by-soldout-badge-dot{width:6px;height:6px;border-radius:50%;background:#e05c5c;animation:bydot 1.5s ease infinite;}
.by-soldout-title{font-family:'Bebas Neue',sans-serif;font-size:clamp(48px,6vw,76px);letter-spacing:.04em;color:var(--bone);line-height:.95;margin-bottom:16px;}
.by-soldout-kit{font-size:11px;letter-spacing:4px;text-transform:uppercase;color:var(--blit);font-weight:600;margin-bottom:28px;}
.by-soldout-apology{border-left:2px solid #e05c5c;padding-left:18px;margin-bottom:28px;}
.by-soldout-apology-head{font-size:16px;color:var(--bone);font-weight:500;line-height:1.55;margin-bottom:6px;}
.by-soldout-apology-body{font-size:14px;color:var(--stone);font-weight:300;line-height:1.7;}
.by-soldout-saved{display:flex;align-items:flex-start;gap:14px;background:rgba(46,109,164,0.07);border:1px solid rgba(46,109,164,0.2);padding:18px 20px;margin-bottom:28px;}
.by-soldout-saved-tick{width:26px;height:26px;border-radius:50%;background:var(--blue);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:12px;color:#fff;margin-top:2px;}
.by-soldout-saved-text{font-size:14px;color:var(--mist);font-weight:300;line-height:1.65;}
.by-soldout-saved-text strong{color:var(--bone);font-weight:600;display:block;margin-bottom:2px;}
.by-soldout-home{font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:.1em;color:var(--stone);text-decoration:none;border:1px solid var(--lineb);padding:13px 24px;text-align:center;transition:border-color .2s,color .2s;display:block;}
.by-soldout-home:hover{border-color:var(--bone);color:var(--bone);}
/* Founder card */
.by-founder-tag{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:var(--blit);font-weight:600;margin-bottom:24px;}
.by-founder-photo-wrap{position:relative;width:88px;height:88px;margin-bottom:20px;}
.by-founder-photo{width:88px;height:88px;border-radius:50%;object-fit:cover;object-position:center top;border:2px solid var(--blue);display:block;}
.by-founder-status{position:absolute;bottom:2px;right:2px;width:16px;height:16px;border-radius:50%;background:#22c55e;border:2px solid var(--char);}
.by-founder-name{font-family:'Bebas Neue',sans-serif;font-size:22px;letter-spacing:.06em;color:var(--bone);line-height:1;margin-bottom:4px;}
.by-founder-role{font-size:11px;letter-spacing:3px;text-transform:uppercase;color:var(--stone);font-weight:500;margin-bottom:24px;}
.by-founder-message{font-size:16px;color:var(--mist);font-weight:300;line-height:1.75;font-style:italic;border-left:2px solid var(--blue);padding-left:18px;margin-bottom:28px;}
.by-founder-message em{font-style:normal;color:var(--bone);font-weight:500;}
.by-founder-sig{font-size:13px;color:var(--stone);font-weight:400;margin-bottom:32px;letter-spacing:.3px;}
.by-ig-btn{display:flex;align-items:center;gap:12px;background:var(--black);border:1px solid var(--lineb);padding:14px 18px;text-decoration:none;transition:border-color .2s,background .2s;}
.by-ig-btn:hover{border-color:var(--blue);background:rgba(46,109,164,0.08);}
.by-ig-icon{width:32px;height:32px;border-radius:8px;background:linear-gradient(135deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888);display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.by-ig-icon svg{width:18px;height:18px;fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;}
.by-ig-text{display:flex;flex-direction:column;gap:1px;}
.by-ig-handle{font-size:14px;color:var(--bone);font-weight:600;letter-spacing:.3px;}
.by-ig-sub{font-size:11px;color:var(--stone);font-weight:300;letter-spacing:.3px;}
@media(max-width:768px){
  .by-soldout-page{grid-template-columns:1fr;padding-top:64px;}
  .by-soldout-left,.by-soldout-right{padding:36px 24px;}
}
/* Kit-contents thumbnail hover-zoom (overrides checkout.css 32x40 defaults) */
.co-product-list .co-product-thumb,.co-product-list .co-product-thumb-ph{width:40px;height:52px;cursor:zoom-in;}
.co-product-preview-fixed{position:fixed;width:220px;height:275px;object-fit:cover;object-position:center;background:var(--dark);border:1px solid var(--line);box-shadow:0 12px 32px rgba(0,0,0,0.6);z-index:2000;pointer-events:none;}
.by-summary-total{display:flex;align-items:baseline;justify-content:space-between;margin:18px 0 8px;font-size:18px;color:var(--bone);}
.by-summary-total strong{font-family:'Bebas Neue',sans-serif;font-size:44px;font-weight:400;}
.by-more{border-top:1px solid var(--line);padding:16px 0;margin-top:12px;color:var(--mist);font-size:15px;line-height:1.5;}
.by-more summary{cursor:pointer;color:var(--bone);font-weight:600;}
.by-more summary:focus-visible{outline:2px solid var(--blit);outline-offset:5px;}
.by-more[open] summary{margin-bottom:16px;}
.by-more a{color:var(--bone);text-decoration:underline;}
.by-more p{margin-top:12px;}
.co-summary-hero{max-height:none;height:auto;aspect-ratio:4/5;object-fit:contain;}
.buy-order-summary{position:static;height:auto;max-height:none;overflow:visible;}
.by-intro{margin-bottom:18px;}
.by-intro-sub{font-size:15px;}
@media(max-width:768px){.by-kits .by-kit-img{height:120px;}.by-kits{gap:12px;}.by-kit{padding:16px;}.by-kit-outcome{font-size:16px;}}

`;

// ── Helpers ───────────────────────────────────────────────────────────────────



// ── Progress bar ──────────────────────────────────────────────────────────────

const STEPS = ['details', 'payment'];
const STEP_LABELS = ['Contact & delivery', 'Payment'];

function ProgressBar({ step }) {
  const idx = STEPS.indexOf(step);
  return (
    <div className="co-progress">
      {STEPS.map((s, i) => (
        <Fragment key={s}>
          <div className={`co-progress-step${i === idx ? ' active' : i < idx ? ' done' : ''}`}>
            <div className="co-progress-dot">{i < idx ? '✓' : i + 1}</div>
            <div className="co-progress-label">{STEP_LABELS[i]}</div>
          </div>
          {i < STEPS.length - 1 && <div className="co-progress-line" />}
        </Fragment>
      ))}
    </div>
  );
}

// ── Mobile header (one-time, no subscription language) ────────────────────────

function KitContentsImage({ kit }) {
  if (kit.id !== 'ritual') return null;
  return <a href="/products/kit/group.webp" target="_blank" rel="noreferrer" className="by-contents-image" aria-label="View the full-size RITUAL Kit photograph">
    <img src="/products/kit/group.webp" alt="All nine products and tools in the SOLUM RITUAL Kit" width="1600" height="1067" loading="lazy" decoding="async" />
    <span>View full-size kit photo</span>
  </a>;
}

function BuyMobileHeader({ kit, order, price, dispatch, arrival, onCta, hideUntilScroll, suppressed = false }) {
  const [open, setOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState(null);

  // Details step: the kit cards above the fold already show photo, price and a
  // buy button — the bar would only cover them. Reveal it once they scroll away.
  const [scrolledPast, setScrolledPast] = useState(false);
  useEffect(() => {
    if (!hideUntilScroll) return undefined;
    const onScroll = () => setScrolledPast(current => nextStickyPriceVisibility({
      visible: current,
      scrollY: window.scrollY,
      suppressed,
    }));
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [hideUntilScroll, suppressed]);
  const products = PRODUCTS.filter(p => kit.productNums.includes(p.num) && !p.comingSoon);

  // Swipe-down-to-dismiss for the expanded panel (a bottom sheet that opens
  // upward). Only engage when the panel is scrolled to the top, so a normal
  // upward scroll through the product list is never hijacked into a close.
  const bodyRef = useRef(null);
  const dragStartY = useRef(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onTouchStart = (e) => {
    if ((bodyRef.current?.scrollTop ?? 0) <= 0) {
      dragStartY.current = e.touches[0].clientY;
      setDragging(true);
    }
  };
  const onTouchEnd = () => {
    if (dragY > 80) setOpen(false);
    dragStartY.current = null;
    setDragging(false);
    setDragY(0);
  };
  const closeSummary = () => { setOpen(false); setDragY(0); setDragging(false); dragStartY.current = null; };

  // Lock the page behind the sheet so the expanded summary can't scroll /buy.
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  // Track the downward drag with a NON-passive listener so we can preventDefault
  // and stop the gesture from scroll-chaining into the page. React's onTouchMove
  // is passive, so preventDefault there is a no-op.
  useEffect(() => {
    const el = bodyRef.current;
    if (!open || !el) return undefined;
    const move = (e) => {
      if (dragStartY.current == null) return;
      const dy = e.touches[0].clientY - dragStartY.current;
      if (dy > 0) { e.preventDefault(); setDragY(dy); } // downward only
    };
    el.addEventListener('touchmove', move, { passive: false });
    return () => el.removeEventListener('touchmove', move);
  }, [open]);

  const concealed = suppressed || (hideUntilScroll && !scrolledPast);

  return (
    <div
      className={`co-mobile-header${concealed ? ' is-concealed' : ''}`}
      aria-hidden={concealed}
      inert={concealed ? true : undefined}
    >
      <div className="co-mobile-header-bar">
        <button
          className="co-mobile-header-info"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          type="button"
        >
          {kit.image && <img src={kit.image} alt="" className="co-mobile-hero-thumb" />}
          <div className="co-mobile-header-left">
            <span className="co-mobile-kit-name">{order?.totalQuantity > 1 ? order.label : kit.name}</span>
            <span className="co-mobile-see-more">
              {open ? 'Hide summary' : "What's inside ›"}
            </span>
          </div>
          <div className="co-mobile-price-block">
            <span className="co-mobile-price">£{order?.promo ? Number(price).toFixed(2) : price}</span>
            <span className="co-mobile-price-note">one-time</span>
          </div>
        </button>
        {onCta && (
          <button type="button" className="co-mobile-cta" onClick={onCta}>
            Continue
          </button>
        )}
      </div>

      {open && (
        <div
          className="co-mobile-header-body"
          ref={bodyRef}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          style={{
            transform: dragY ? `translateY(${dragY}px)` : undefined,
            transition: dragging ? 'none' : 'transform 0.22s ease',
          }}
        >
          <div className="co-mobile-sheet-head">
            <span className="co-mobile-sheet-grab" aria-hidden="true" />
            <button
              type="button"
              className="co-mobile-sheet-close"
              onClick={closeSummary}
              aria-label="Close summary"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="co-mobile-dispatch">
            {deliverySummary(dispatch, arrival)}
          </div>
          {order?.totalQuantity > 1 && <KitOrderLines order={order} />}
          <KitContentsImage kit={kit} />
          <div className="co-mobile-products">
            {products.map(p => (
              <button
                key={p.num}
                type="button"
                className="co-mobile-product"
                onClick={() => p.media?.still && setZoomSrc(productLeadPhoto(p).src)}
              >
                {p.media?.still
                  ? <img src={productLeadPhoto(p).src} alt={productLeadPhoto(p).alt} className="co-mobile-product-thumb" loading="lazy" />
                  : <span className="co-mobile-product-thumb ph" />}
                <span className="co-mobile-product-num">{p.num}</span>
                <span className="co-mobile-product-name">
                  {p.name}
                  {p.outcome?.tileAfter && <span className="co-mobile-product-outcome">{p.outcome.tileAfter}</span>}
                </span>

                {p.media?.still && <span className="co-mobile-product-zoom" aria-hidden="true">⤢</span>}
              </button>
            ))}
          </div>

          <div className="co-mobile-trust">
            <div className="co-mobile-trust-line">📦 {deliveryService} · {offerActive() ? <><s style={{ color: 'var(--stone)' }}>£5.95</s> <span style={{ color: '#4a8fc7', fontWeight: 600 }}>FREE</span></> : 'Free'} · UK only</div>
            <div className="co-mobile-trust-line">🔒 Secured by Stripe · encrypted end to end</div>
            <div className="co-mobile-trust-line">✓ 14-day returns · <a href="/terms#s7" className="co-returns-link">T&amp;Cs apply</a></div>
            <div className="co-mobile-trust-line">📞 Questions? <a href="tel:03330502313" className="co-returns-link" onClick={() => capture('buy_phone_clicked')}>0333 050 2313</a> · Mon–Fri 9–5</div>
            <div className="co-mobile-trust-line">🏢 Bysolum Limited · Company No. 17117056</div>
          </div>
        </div>
      )}

      {zoomSrc && (
        <div className="co-mobile-zoom-overlay" onClick={() => setZoomSrc(null)} role="dialog" aria-modal="true">
          <img src={zoomSrc} alt="" className="co-mobile-zoom-img" />
          <span className="co-mobile-zoom-hint">Tap to close</span>
        </div>
      )}
    </div>
  );
}

// ── Desktop right panel ───────────────────────────────────────────────────────

function BuyOrderSummary({ kit, order, price, dispatch, arrival }) {
  const products = PRODUCTS.filter(p => kit.productNums.includes(p.num) && !p.comingSoon);
  return (
    <aside className="co-right buy-order-summary" aria-label="Order summary">
      {order?.totalQuantity > 1 ? <><div className="co-kit-name">Your kits</div><KitOrderLines order={order} /></> : <>{kit.image && <img src={kit.image} alt={`${kit.name} kit`} className="co-summary-hero" />}<div className="co-kit-name">{kit.name}</div></>}
      {kit.id === 'ritual' && <span className="by-kit-award-label">Award-winning kit</span>}
      <MetaPromoSummary order={order} />
      <div className="by-summary-total"><span>Total</span><strong>£{order?.promo ? Number(price).toFixed(2) : price}</strong></div>
      <p className="co-price-sub">One-time purchase · Free UK delivery</p>
      <p className="co-price-sub">{deliverySummary(dispatch, arrival)}</p>
      <details className="by-more" open>
        <summary>What's inside · {products.length} essentials</summary>
        <KitContentsImage kit={kit} />
        <div className="co-product-list">
          {products.map(p => (
            <div key={p.num} className="co-product">
              {p.media?.still && <img src={productLeadPhoto(p).src} alt={productLeadPhoto(p).alt} className="co-product-thumb" loading="lazy" />}
              <span className="co-product-num">{p.num}</span><span>{p.name}{p.size ? ` · ${p.size}` : ''}</span>
            </div>
          ))}
        </div>
        <p className="co-price-sub">Step-by-step ritual guide included.</p>
      </details>
      <details className="by-more">
        <summary>Delivery, returns and help</summary>
        <p>Free UK delivery with {deliveryService}.</p>
        <p>14-day returns. <a href="/terms#s7">View conditions</a></p>
        <p>Questions? <a href="tel:03330502313" onClick={() => capture('buy_phone_clicked')}>0333 050 2313</a> · Mon to Fri, 9 to 5</p>
      </details>
    </aside>
  );
}

// ── Step 3: Payment ───────────────────────────────────────────────────────────

function StepPayment({ activeKit, order, price, payInfo, form, source, onBack, onEditDetails, onEditOrder, onRestart }) {
  const stripe     = useStripe();
  const elements   = useElements();
  const submitting = useRef(false);
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState('');
  const [, setPaymentType] = useState('card');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const remaining = useReservationDeadline(payInfo.reservation_expires_at);

  async function editPayment(action) {
    if(submitting.current) return;
    submitting.current=true; setLoading(true); setError('');
    try {await action();} catch(error) {setError(error.message);} finally {submitting.current=false;setLoading(false);}
  }

  const navigate = useNavigate();

  async function handlePay(e) {
    e.preventDefault();
    if (!stripe || !elements || submitting.current || !canConfirmReservation(payInfo.reservation_expires_at)) return;
    submitting.current = true;
    setLoading(true);
    setError('');

    try {
      const successParams = new URLSearchParams({
        kit:      activeKit.id,
        source,
        dispatch: payInfo.dispatch_date ?? '',
        arrival:  payInfo.arrival_date  ?? '',
        amount:   String(payInfo.amount_pence),
      });

      const piId = payInfo.client_secret?.split('_secret_')[0];
      ttqPlaceAnOrder(order.totalQuantity > 1 ? null : activeKit.id, order.label, payInfo.amount_pence / 100, piId, order.totalQuantity > 1 ? order.items : undefined);

      const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/success?${successParams.toString()}`,
          payment_method_data: {
            billing_details: {
              name:    [form.first_name, form.last_name].filter(Boolean).join(' ') || undefined,
              email:   form.email   || undefined,
              phone:   form.phone   || undefined,
              address: {
                line1:       form.line1    || undefined,
                line2:       form.line2    || undefined,
                city:        form.city     || undefined,
                postal_code: form.postcode || undefined,
                state:       form.county   || null,
                country:     'GB',
              },
            },
          },
        },
        redirect: 'if_required',
      });

      if (confirmError) {
        capture('checkout_error', { kit: activeKit.id, source, stage: 'confirm', message: errText(confirmError.message) });
        setError(confirmError.message ?? 'Payment failed. Please try again.');
      } else if (paymentIntent?.status === 'succeeded' || paymentIntent?.status === 'processing') {
        const paymentResult = rememberPaymentResult(paymentIntent, activeKit.id, undefined, order.promo ? order : order.items);
        clearReservationAttempt('buy');
        successParams.set('ref', paymentIntent.id);
        navigate(`/success?${successParams.toString()}`, { state: { paymentResult } });
        return;
      } else {
        capture('checkout_error', { kit: activeKit.id, source, stage: 'confirm', message: `unexpected status ${paymentIntent?.status}` });
        setError('Something went wrong. Please try again or contact contact@bysolum.co.uk.');
      }
    } catch {
      capture('checkout_error', { kit: activeKit.id, source, stage: 'network', message: '' });
      setError('Something went wrong. Please try again or contact contact@bysolum.co.uk.');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handlePay} noValidate>
      <div className="co-step-heading">Payment.</div>
      <div className="co-step-subhead">Your card details are encrypted, never stored on our servers.</div>

      <div className="co-email-confirm">
        <span className="co-email-confirm-label">Paying as</span>
        <span className="co-email-confirm-value">{form.email}</span>
        <button type="button" className="co-email-confirm-edit" disabled={loading} onClick={() => editPayment(onEditDetails)}>Wrong? Edit ›</button>
      </div>

      <div className="co-order-pill">
        <div className="co-order-pill-kit">{order.totalQuantity > 1 ? `Your ${order.label}` : `${activeKit.name} · One-Time Kit`}</div>
        {order.totalQuantity > 1 && <KitOrderLines order={order} />}
        {MULTI_KIT_ENABLED && <button type="button" className="kit-order-link" disabled={loading} onClick={() => editPayment(onEditOrder)}>Edit kits</button>}
        <MetaPromoSummary order={order} />
        <div className="co-order-pill-charge-row">
          <span className="co-order-pill-charge-label">Charged today</span>
          <span className="co-order-pill-charge-amount">£{order?.promo ? Number(price).toFixed(2) : price}</span>
        </div>
        <div className="co-order-pill-detail">
          Ships {payInfo.dispatch_date} · Est. delivery {payInfo.arrival_date}
        </div>
      </div>

      <ReservationTimer remaining={remaining} busy={loading} onRestart={() => editPayment(onRestart)} />
      <div className="co-payment-element-wrap">
        <PaymentElement
          onChange={(e) => setPaymentType(e.value?.type ?? 'card')}
          onReady={() => capture('checkout_payment_ready', { ref: checkoutPaymentReference(payInfo.client_secret), kit: activeKit.id, source, method: 'standard' })}
          onLoadError={() => capture('checkout_error', { kit: activeKit.id, source, stage: 'payment_element', message: '' })}
          options={{
            layout: 'tabs',
            fields: { billingDetails: 'never' },
          }}
        />
      </div>

      {error && <div className="co-error" data-testid="pay-error">{error}</div>}

      <label className="co-terms-check">
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={e => setTermsAccepted(e.target.checked)}
        />
        <span>
          I agree to the{' '}
          <a href="/terms" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a>
          {' '}and{' '}
          <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
        </span>
      </label>

      <button type="submit" className="co-submit" disabled={!stripe || !elements || loading || !termsAccepted || remaining === 0} data-testid="pay-btn">
        {loading ? 'Processing…' : `Pay £${order?.promo ? Number(price).toFixed(2) : price} Now →`}
      </button>

      <div className="co-trust-row">
        <span style={{ fontSize: 13, color: '#a09bff' }}>🔒</span>
        <span className="co-trust-row-text">256-bit SSL · Secured by</span>
        <span className="co-trust-row-brand">Stripe</span>
      </div>

      <button type="button" className="co-back-btn" disabled={loading} onClick={() => editPayment(onBack)}>
        ← Back to contact & delivery
      </button>
    </form>
  );
}

// Truncate error text for analytics payloads — PostHog properties, not logs.
const errText = (m) => String(m ?? '').slice(0, 200);

// ── Main component ────────────────────────────────────────────────────────────

// ── Mitt demo loop ─────────────────────────────────────────────────────────
// The product demos itself: dead skin visibly rolling off is the single most
// convincing asset in this category. Compact thumbnail loop + caption.
function MittDemo() {
  const v = videoFor('02-italy-towel-mitt');
  const wrapRef = useRef(null);
  // The film is 0.8-1.9 MB; loading it on page-open competes with Stripe and
  // checkout assets. Mount the <video> only
  // when the section approaches the viewport; until then show the poster.
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!v || !wrapRef.current) return undefined;
    let io;
    // Arm the observer only after window load, so the film never competes
    // with Stripe/fonts/images during the initial page load.
    const arm = () => {
      if (!wrapRef.current) return;
      io = new IntersectionObserver(
        ([e]) => { if (e.isIntersecting) setInView(true); },
        { rootMargin: '200px' },
      );
      io.observe(wrapRef.current);
    };
    if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm, { once: true });
    return () => { window.removeEventListener('load', arm); io?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!v) return null;
  return (
    <div className="by-demo" ref={wrapRef}>
      {inView ? (
        <video
          className="by-demo-video"
          autoPlay muted loop playsInline preload="none"
          poster={v.poster}
          aria-label="Italy Towel Mitt lifting dead skin on first use"
        >
          <source src={v.webm} type="video/webm" />
          <source src={v.mp4} type="video/mp4" />
        </video>
      ) : (
        <img className="by-demo-video" src={v.poster} alt="" aria-hidden="true" />
      )}
      <div className="by-demo-text">
        <div className="by-demo-head">Watch it work</div>
        <div className="by-demo-caption">First use. Weeks of dead skin your shower never touched. You'll see it roll off.</div>
      </div>
    </div>
  );
}

export default function BuyPage() {
  const metaPromo = useMetaPromo();
  const promo = metaPromo.promo;
  const offerPending = metaPromo.sharedOffer?.pending === true;
  const offerUnresolved = Boolean(metaPromo.sharedOffer && !promo);
  const [params, setParams] = useSearchParams();
  const { state: entryState } = useLocation();
  const navigate = useNavigate();

  const landingViewed = useRef(false);
  const source    = normalizeCheckoutSource(params.get('source'));
  const preselect = resolveBuyKit(params.get('kit'));
  const [guidedAttribution] = useState(() => guidedCheckoutAttribution(entryState, preselect));
  const isFirstBatch = source === 'first_batch';

  // React Router's history writes an idx into history.state; 0 means /buy is
  // the first entry in this tab (ad click / direct landing) — a "Back to kits"
  // link would point at a page the visitor has never seen.
  const fromStorefront = entryState?.checkoutEntry === 'site';
  const isDirectLanding = !fromStorefront && (typeof window === 'undefined' || (window.history.state?.idx ?? 0) === 0);

  // Intro length is determined by explicit on-site navigation state, never
  // by a kit query parameter: ad links may also preselect a kit.
  // Keep a preselected kit collapsed until the customer asks to change it.

  // Kit CTAs and the sticky bar scroll to wallets + the details form.
  const formStartRef = useRef(null);
  const cardFormRef = useRef(null);
  const startedCardForm = useRef(false);
  const scrollToForm = () => formStartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const [inventory, setInventory]       = useState(null);
  const [selectedKit, setSelectedKit]   = useState(preselect ?? 'ritual');
  const [items, setItems] = useState(() => MULTI_KIT_ENABLED ? (parseKitSelectionParam(params.get('items')) ?? (preselect ? [{ kit_id: preselect, quantity: 1 }] : restoreKitSelection('ritual'))) : [{ kit_id: preselect ?? 'ritual', quantity: 1 }]);
  const [quantityEditorOpen, setQuantityEditorOpen] = useState(false);
  const [quickOrderError, setQuickOrderError] = useState('');
  const [expressBusy, setExpressBusy] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState(null);
  const expressAttempt = useRef(null);
  const [step, setStep]                 = useState('details'); // details | payment | soldout
  const [form, setForm]                 = useState({ first_name: '', last_name: '', email: '', phone: '', line1: '', line2: '', city: '', county: '', postcode: '' });
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const [clientSecret, setClientSecret] = useState(null);
  const [payInfo, setPayInfo]           = useState(null);
  const [soldoutSaved, setSoldoutSaved] = useState(false);
  const [waitlistRequested, setWaitlistRequested] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const waitlistInFlight = useRef(false);
  const viewedSoldoutKits = useRef(new Set());
  const [expressAvailable, setExpressAvailable] = useState(false);
  const [expressStatus, setExpressStatus] = useState('loading');
  const expressReady = ['ready', 'unavailable', 'error'].includes(expressStatus);
  const [kitPickerOpen, setKitPickerOpen]       = useState(false);

  const IAB_CONTINUE_KEY = 'solum_iab_gate_continue';
  const [iabContinued, setIabContinued] = useState(() => {
    try { return sessionStorage.getItem(IAB_CONTINUE_KEY) === '1'; } catch { return false; }
  });
  const iabGate = typeof window !== 'undefined' && !iabContinued && shouldShowIabGate(undefined, window.location.search);
  const continueInApp = () => {
    try { sessionStorage.setItem(IAB_CONTINUE_KEY, '1'); } catch { /* unavailable */ }
    setIabContinued(true);
    requestAnimationFrame(focusCardForm);
  };

  const authHeaders = { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` };

  // Stripe's wallet iframe can take several seconds to decide which methods
  // this browser supports. Never leave a permanent skeleton if scripts fail.
  useEffect(() => {
    setExpressAvailable(false);
    setExpressStatus('loading');
    const timeout = setTimeout(() => setExpressStatus(status => status === 'loading' ? 'slow' : status), 4000);
    return () => clearTimeout(timeout);
  }, [selectedKit, items]);

  // Restore state after a failed redirect-based card payment.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('solum_payment_retry') ?? '{}');
      if (!saved.clientSecret || !saved.form) {
        for (const flow of ['buy','express']) {
          const pending=restorePendingPromoAttempt(flow);
          if (!pending) continue;
          const body=pending.body;
          const originalItems=normalizeKitItems(body.items ?? [{kit_id:body.kit_id,quantity:1}]);
          setItems(originalItems);setSelectedKit(body.kit_id ?? originalItems[0].kit_id);
          setForm(Object.fromEntries(['first_name','last_name','email','phone','line1','line2','city','county','postcode'].map(key=>[key,String(body[key]??'')])));
          setPendingRecovery(flow);setStep('details');
          break;
        }
        return;
      }
      if (params.get('resume') !== '1' && !(['buy', 'express'].includes(saved.flow) && saved.payInfo?.reservation_expires_at && (!params.get('kit') || saved.kit === params.get('kit')))) return;
      const savedItems = saved.items ?? [{ kit_id: saved.kit ?? 'ritual', quantity: 1 }];
      if (!MULTI_KIT_ENVIRONMENT && kitOrder(savedItems).totalQuantity > 1) return;
      paymentKitOrder(saved.payInfo, savedItems);
      setItems(normalizeKitItems(savedItems));
      rememberPaymentOrder(saved.clientSecret, paymentKitOrder(saved.payInfo, savedItems));
      setForm(Object.fromEntries(['first_name', 'last_name', 'email', 'phone', 'line1', 'line2', 'city', 'county', 'postcode'].map(key => [key, String(saved.form[key] ?? '')])));
      if (saved.flow === 'express') {
        expressAttempt.current = saved.payInfo;
        if (saved.kit) setSelectedKit(saved.kit);
        return;
      }
      setPayInfo(saved.payInfo);
      setClientSecret(saved.clientSecret);
      if (saved.kit) setSelectedKit(saved.kit);
      setStep('payment');
      jumpTop();
      if (!saved.payInfo?.reservation_expires_at) sessionStorage.removeItem('solum_payment_retry');
    } catch { /* Storage can be unavailable. */ }
  }, []); // eslint-disable-line

  // Always open the buy flow at the top, regardless of the scroll position it was clicked from.
  useLayoutEffect(() => { jumpTop(); }, []);

  useEffect(() => {
    if (landingViewed.current) return;
    landingViewed.current = true;
    captureCampaignAttribution();
    capture('buy_page_viewed', { ...guidedAttribution, source, preselect: preselect ?? 'none' });
    if (!guidedAttribution) {
      fbViewContent(preselect ?? 'ritual', KIT_PRICES[preselect ?? 'ritual']);
      ttqViewContent(preselect ?? 'ritual', 'SOLUM Kit', KIT_PRICES[preselect ?? 'ritual']);
    }
  }, []); // eslint-disable-line

  useEffect(() => {
    readCheckoutInventory(SUPABASE_URL, authHeaders)
      .then(setInventory)
      .catch(() => setInventory(null));
  }, []); // eslint-disable-line

  // Ticks every 30s so the dispatch date stays current
  // across the 6 PM boundary without a reload.
  const [, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const dispatch = getDispatchDate();
  const arrival  = estDeliveryDate(dispatch);

  const activeKit = KITS.find(k => k.id === selectedKit) ?? KITS.find(k => k.id === 'ritual');
  const heldExpressOrder = expressAttempt.current?.promo ? paymentKitOrder(expressAttempt.current,items) : null;
  const order = step === 'payment' && payInfo ? paymentKitOrder(payInfo, items) : heldExpressOrder ?? kitOrder(items, promo);
  const price = order.amountPence / 100;
  const prices = order.promo
    ? { originalPrice: `£${order.subtotalPence / 100}`, price: `£${price.toFixed(2)}` }
    : { price: `£${price}` };
  const checkoutBusy = loading || expressBusy;
  const canAddCode = metaPromo.canEnterCode && !pendingRecovery && !quantityEditorOpen;
  const claimedWelcomeEmail = metaPromo.welcome && promo?.valid ? promo.email : null;
  useEffect(() => {
    if (claimedWelcomeEmail) setForm(current => current.email ? current : { ...current, email: claimedWelcomeEmail });
  }, [claimedWelcomeEmail]);
  useEffect(() => metaPromo.setCheckoutGuard({
    suppressed: step !== 'details' || checkoutBusy || quantityEditorOpen || ((kitPickerOpen || iabGate) && !metaPromo.welcome),
    beforeApply: async () => {
      if (step !== 'details' || loading || expressBusy) throw Error('Finish your current checkout step before changing your offer.');
      assertReservationEditable('express', expressAttempt.current);
      assertReservationEditable('buy', payInfo);
      setLoading(true);
      try { await retireExpressAttempt(); }
      finally { setLoading(false); }
    },
    onApplied: email => setForm(current => ({...current,email})),
  }), [metaPromo.setCheckoutGuard, metaPromo.welcome, step, checkoutBusy, quantityEditorOpen, kitPickerOpen, iabGate]); // eslint-disable-line react-hooks/exhaustive-deps
  const alternativeKit = KITS.find(kit => kit.id !== selectedKit && !kit.comingSoon && !kit.hidden && inventory?.[kit.id]?.available === true);

  useEffect(() => {
    if (inventory?.[selectedKit]?.available !== false || viewedSoldoutKits.current.has(selectedKit)) return;
    viewedSoldoutKits.current.add(selectedKit);
    captureStockEvent('soldout_viewed', { kit: selectedKit, checkout_flow: 'one_time' });
  }, [inventory, selectedKit]);

  function onChange(field) { return e => setForm(f => ({ ...f, [field]: e.target.value })); }

  async function showSoldOut(buyerForm = form, stage = 'details') {
    // Wallet metadata also contains nullable fields. Preserve the editable
    // form's string values so a rejected wallet email can be corrected.
    setForm(Object.fromEntries(Object.keys(form).map(key => [key, buyerForm[key] ?? ''])));
    setInventory(null);
    setSoldoutSaved(false);
    setWaitlistRequested(false);
    setSwitchError('');
    setError('');
    setLoading(true);
    setStep('soldout');
    jumpTop();
    captureStockEvent('soldout_detected', { kit: selectedKit, checkout_flow: 'one_time', stage, details_shared: Boolean(buyerForm.email?.trim()) });
    let fresh = null;
    try { fresh = await readCheckoutInventory(SUPABASE_URL, authHeaders); } catch { /* never recommend unverified stock */ }
    setInventory({ ...fresh, [selectedKit]: { available: false, count: 0 } });
    setLoading(false);
  }

  async function joinSoldOutWaitlist() {
    if (waitlistInFlight.current || loading) return;
    waitlistInFlight.current = true;
    setWaitlistRequested(true);
    setLoading(true);
    setError('');
    try {
      captureStockEvent('soldout_waitlist_attempted', { kit: selectedKit, checkout_flow: 'one_time' });
      const result = await saveStockWaitlist(SUPABASE_URL, authHeaders, form, selectedKit);
      setSoldoutSaved(true);
      captureStockEvent('soldout_waitlist_saved', { kit: selectedKit, checkout_flow: 'one_time', result: result.status });
    } catch (err) {
      captureStockEvent('soldout_waitlist_failed', { kit: selectedKit, checkout_flow: 'one_time', reason: err.name === 'TimeoutError' ? 'timeout' : 'request_failed' });
      setError(err.name === 'TimeoutError'
        ? 'We could not confirm your signup. Please try again.'
        : err.message || 'We could not save your details. Please try again.');
    } finally {
      waitlistInFlight.current = false;
      setLoading(false);
    }
  }

  function assertPromoOrderEditable() {
    assertReservationEditable('express',expressAttempt.current,true);
    assertReservationEditable('buy',payInfo,true);
  }

  async function switchKit(kitId) {
    if (checkoutBusy) return;
    setLoading(true);
    setSwitchError('');
    try {
      assertPromoOrderEditable();
      await retireExpressAttempt();
      const fresh = await readCheckoutInventory(SUPABASE_URL, authHeaders);
      setInventory(fresh);
      if (fresh[kitId]?.available !== true) {
        setSwitchError(`${kitId.toUpperCase()} has just sold out or its availability could not be confirmed. You can still join the waitlist.`);
        return;
      }
      selectSingleKit(kitId);
      setClientSecret(null);
      setPayInfo(null);
      try { sessionStorage.removeItem('solum_payment_retry'); } catch { /* unavailable */ }
      setError('');
      setSoldoutSaved(false);
      setWaitlistRequested(false);
      setKitPickerOpen(false);
      setStep('details');
      captureStockEvent('soldout_kit_switched', { from: selectedKit, kit: kitId, checkout_flow: 'one_time' });
      jumpTop();
    } catch {
      setSwitchError('We could not check availability. Please try switching again shortly.');
    } finally { setLoading(false); }
  }

  function focusCardForm() {
    const cardForm = cardFormRef.current;
    cardForm?.focus({ preventScroll: true });
    cardForm?.scrollIntoView({ block: 'start' });
  }

  function trackCardFormStart(e) {
    if (startedCardForm.current || e.target.tagName !== 'INPUT') return;
    startedCardForm.current = true;
    capture('checkout_form_started', { ...guidedAttribution, source, kit: selectedKit, method: 'standard' });
  }

  async function handleCardDetails(e) {
    e.preventDefault();
    if (checkoutBusy || quantityEditorOpen || offerUnresolved) return;
    setError('');
    function rejectDetails(reason, message) {
      capture('checkout_validation_failed', { ...guidedAttribution, source, kit: selectedKit, method: 'standard', reason });
      setError(message);
    }

    try {
      assertReservationEditable('express', expressAttempt.current, true);
      promoPaymentFields(promo, form.email);
    } catch (cause) {
      rejectDetails('offer_or_reservation', cause.message);
      return;
    }
    const emailVal = form.email.trim();
    if (!form.first_name.trim()) return rejectDetails('first_name_required', 'First name is required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) return rejectDetails('email_invalid', 'Please enter a valid email address.');
    if (form.phone.trim() && !isValidUKPhone(form.phone)) return rejectDetails('phone_invalid', 'Please enter a valid UK phone number (e.g. 07700 900000 or +44 7700 900000).');

    setLoading(true);
    try {
      // An invalid MX result can catch a typo. Resolver failures let the shopper through.
      const domain = emailVal.split('@')[1];
      if (await checkEmailDomain(domain) === 'invalid') {
        capture('email_mx_blocked', { domain, kit: selectedKit, source });
        rejectDetails('email_domain_invalid', `We couldn't find a mail server for ${domain}. Please double-check your email.`);
        return;
      }
      try {
        if (await retireExpressAttempt()) return;
      } catch (cause) {
        rejectDetails('wallet_reservation_unavailable', cause.message);
        return;
      }
      // Refresh the display inventory. The payment endpoint still enforces stock.
      let latestInventory = null;
      try { latestInventory = await readCheckoutInventory(SUPABASE_URL, authHeaders); } catch { /* Authoritative check at payment. */ }
      setInventory(latestInventory);
      const stockError = kitStockError(items, latestInventory);
      if (stockError && order.totalQuantity > 1) {
        setError(stockError);
        setQuantityEditorOpen(true);
        return;
      }
      if (latestInventory?.[selectedKit]?.available === false) {
        await showSoldOut(form);
        return;
      }

      if (!form.line1.trim()) return rejectDetails('address_required', 'Address line 1 is required.');
      if (!form.city.trim()) return rejectDetails('city_required', 'City is required.');
      if (!form.postcode.trim()) return rejectDetails('postcode_required', 'Postcode is required.');

      capture('checkout_details_submitted', { kit: order.totalQuantity > 1 ? null : selectedKit, items: order.items, total_quantity: order.totalQuantity, source });
      const requestBody = await buildFirstBoxPaymentIntentBody({
        kitId: selectedKit,
        items,
        promo,
        form,
        source,
        siteHost: window.location.hostname,
        tikTokIds: getTikTokIds(),
        metaIds: getMetaIds(),
        attribution: captureAwinAttribution(),
      });
      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-first-box-payment-intent`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(await withReservationAttempt(requestBody, 'buy')),
      });
      const data = localiseReservation(await res.json());
      if (!res.ok) {
        if (data.error === 'shared_offer_ineligible') {
          clearReservationAttempt('buy');
          setPendingRecovery(null);
          setStep('details');
        }
        if (['reservation_expired', 'sold_out'].includes(data.error)) { clearReservationAttempt('buy'); setPendingRecovery(null); }
        if (res.status === 409 && data.error === 'sold_out') {
          if (order.totalQuantity > 1) {
            setError(data.message ?? `${(data.kit_id ?? 'Requested kit').toUpperCase()} has insufficient stock. Please update your quantities.`);
            try { setInventory(await readCheckoutInventory(SUPABASE_URL, authHeaders)); } catch { /* The endpoint remains authoritative. */ }
            setStep('details'); setQuantityEditorOpen(true); return;
          }
          await showSoldOut(form, 'payment');
          return;
        }
        capture('checkout_error', { kit: selectedKit, source, stage: 'create_intent', message: errText(data.message ?? data.error) });
        setError(data.message ?? data.error ?? 'Something went wrong. Please try again.');
        return;
      }

      let confirmedOrder;
      try { confirmedOrder = paymentKitOrder(data, items, promo); }
      catch (cause) { await releaseReservation(SUPABASE_URL, authHeaders, data); clearReservationAttempt('buy'); throw cause; }
      rememberPaymentOrder(data.client_secret, confirmedOrder.promo ? confirmedOrder : confirmedOrder.items);
      identify(form.email.trim().toLowerCase(), { first_name: form.first_name.trim(), kit: selectedKit, source });
      capture('checkout_delivery_submitted', { kit: order.totalQuantity > 1 ? null : selectedKit, items: confirmedOrder.items, total_quantity: confirmedOrder.totalQuantity, source });
      capture('checkout_initiated', { ...guidedAttribution, ref: checkoutPaymentReference(data.client_secret), kit: order.totalQuantity > 1 ? null : selectedKit, source, price: confirmedOrder.amountPence / 100, items: confirmedOrder.items, total_quantity: confirmedOrder.totalQuantity, method: 'standard' });
      fbInitiateCheckout(order.totalQuantity > 1 ? null : selectedKit, confirmedOrder.amountPence / 100, { email: form.email.trim().toLowerCase(), phone: form.phone.trim() }, order.totalQuantity > 1 ? confirmedOrder.items : undefined, checkoutPaymentReference(data.client_secret));
      ttqIdentify(form.email.trim().toLowerCase());
      ttqInitiateCheckout(order.totalQuantity > 1 ? null : selectedKit, confirmedOrder.label, confirmedOrder.amountPence / 100, order.totalQuantity > 1 ? confirmedOrder.items : undefined);
      ttqAddPaymentInfo(order.totalQuantity > 1 ? null : selectedKit, confirmedOrder.label, confirmedOrder.amountPence / 100, order.totalQuantity > 1 ? confirmedOrder.items : undefined);
      try { sessionStorage.setItem('solum_buyer_email', form.email.trim().toLowerCase()); } catch { /* Storage can be unavailable. */ }

      setPendingRecovery(null);
      setClientSecret(data.client_secret);
      setPayInfo(data);
      setStep('payment');
      jumpTop();
      try {
        sessionStorage.setItem('solum_payment_retry', JSON.stringify({
          clientSecret: data.client_secret, payInfo: data, form, kit: selectedKit, items, source, flow: 'buy',
        }));
      } catch { /* Storage can be unavailable. */ }
    } catch (cause) {
      capture('checkout_error', { kit: selectedKit, source, stage: 'network', message: '' });
      setError(cause.message || 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function leavePayment() {
    await releaseReservation(SUPABASE_URL,authHeaders,payInfo);
    clearReservationAttempt('buy');
    setPendingRecovery(null);
    try { setInventory(await readCheckoutInventory(SUPABASE_URL, authHeaders)); } catch { setInventory(null); }
    if (!MULTI_KIT_ENABLED && payInfo?.checkout_flow === 'multi_kit_v1') resetSingleKit(selectedKit);
    setClientSecret(null); setPayInfo(null); setStep('details'); jumpTop();
  }

  // ── Shared header + summary props ─────────────────────────────────────────

  async function retireExpressAttempt() {
    if (!expressAttempt.current) return;
    const resetToSingle = !MULTI_KIT_ENABLED && expressAttempt.current.checkout_flow === 'multi_kit_v1';
    await releaseReservation(SUPABASE_URL, authHeaders, expressAttempt.current);
    expressAttempt.current = null;
    clearReservationAttempt('express');
    setPendingRecovery(null);
    if (resetToSingle) resetSingleKit(selectedKit);
    try { setInventory(await readCheckoutInventory(SUPABASE_URL, authHeaders)); } catch { setInventory(null); }
    return resetToSingle;
  }

  async function openQuantityEditor() {
    if (checkoutBusy) return;
    setLoading(true); setError('');
    try { assertPromoOrderEditable(); await retireExpressAttempt(); setQuantityEditorOpen(true); setKitPickerOpen(false); }
    catch (cause) { setError(cause.message); }
    finally { setLoading(false); }
  }

  function applyItems(nextItems, availability = inventory) {
    const next = normalizeKitItems(nextItems);
    const stockError = kitStockError(next, availability);
    if (stockError) throw Error(stockError);
    setItems(next); saveKitSelection(next);
    const primary = next.some(item => item.kit_id === selectedKit) ? selectedKit : next[0].kit_id;
    setSelectedKit(primary);
    const search = new URLSearchParams(params); search.set('kit', primary); search.delete('resume');
    if (kitOrder(next).totalQuantity > 1) search.set('items', kitSelectionParam(next)); else search.delete('items');
    setParams(search, { replace: true, state: entryState });
    setQuantityEditorOpen(false); setError(''); setQuickOrderError('');
    for (const item of next) {
      const previousQuantity = items.find(previous => previous.kit_id === item.kit_id)?.quantity ?? 0;
      const quantity = item.quantity - previousQuantity;
      if (quantity > 0) trackAddToCart(item.kit_id, guidedAttribution, { promo, quantity, cartEdit: true });
    }
  }

  function selectSingleKit(id) {
    if (checkoutBusy) return;
    resetSingleKit(id);
  }

  function canQuickChange(id, delta) {
    const next = changeKitQuantity(items,id,delta,expressAttempt.current ? undefined : inventory);
    return kitSelectionParam(next) !== kitSelectionParam(items);
  }

  async function quickChange(id, delta) {
    if (checkoutBusy || !MULTI_KIT_ENABLED) return;
    const next = changeKitQuantity(items,id,delta);
    if (kitSelectionParam(next) === kitSelectionParam(items)) return;
    setLoading(true); setError(''); setQuickOrderError('');
    try {
      assertPromoOrderEditable();
      const hadHold = Boolean(expressAttempt.current);
      await retireExpressAttempt();
      let available = inventory;
      if (hadHold) {
        available = await readCheckoutInventory(SUPABASE_URL,authHeaders);
        setInventory(available);
      }
      applyItems(next,available);
    } catch (cause) { setQuickOrderError(cause.message || 'We could not update your quantities. Please try again.'); }
    finally { setLoading(false); }
  }

  const quickControls = MULTI_KIT_ENABLED ? { disabled: checkoutBusy, canChange: canQuickChange, onChange: quickChange } : undefined;

  function resetSingleKit(id) {
    const selection = [{ kit_id: id, quantity: 1 }];
    setQuickOrderError('');
    setSelectedKit(id); setItems(selection); saveKitSelection(selection);
    const search = new URLSearchParams(params); search.set('kit', id); search.delete('items'); search.delete('resume');
    setParams(search, { replace: true, state: entryState });
  }

  const headerProps = { kit: activeKit, order, price, dispatch, arrival, inventory };
  const expressCheckoutElement = offerUnresolved ? null : !MULTI_KIT_ENABLED && order.totalQuantity > 1
    ? <p className="by-express-status" role="status">Your previous order is reserved. Continue below to release it and start with one kit.</p>
    : (
    <>
      {expressStatus === 'slow' && <p className="by-express-status" role="status">Express checkout is taking a little longer. You can continue with card payment.</p>}
      {expressStatus === 'error' && !iabGate && <p className="by-express-status" role="status">Express checkout could not load. You can continue with your details below.</p>}
      <div className="by-express-slot" aria-busy={expressStatus === 'loading'}>
      {expressStatus === 'loading' && <div className="by-express-skel" role="status" aria-label="Loading express checkout" />}
      <Elements
        key={`${kitSelectionParam(items)}:${order.promo?.code ?? "gross"}`}
        stripe={stripePromise}
        options={expressElementsOptions({
          amountPence: price * 100,
          appearance: stripeAppearance,
        })}
      >
        <ExpressCheckout
          kitId={selectedKit}
          items={items}
          promo={promo}
          pendingRecoveryFlow={pendingRecovery}
          attemptRef={expressAttempt}
          onBusyChange={setExpressBusy}
          kitName={activeKit?.name ?? selectedKit}
          price={price}
          source={source}
          guidedAttribution={guidedAttribution}
          supabaseUrl={SUPABASE_URL}
          authHeaders={authHeaders}
          onError={setError}
          onSoldOut={order.totalQuantity > 1 ? async () => { clearReservationAttempt('express'); setError('There is not enough stock for these quantities. Please update your order.'); try { setInventory(await readCheckoutInventory(SUPABASE_URL, authHeaders)); } catch { /* Endpoint checks again. */ } setQuantityEditorOpen(true); } : buyer => showSoldOut(buyer, 'express')}
          onAvailability={(available) => {
            setExpressAvailable(available);
            setExpressStatus(available ? 'ready' : 'unavailable');
          }}
          onLoadError={() => setExpressStatus('error')}
        />
      </Elements>
      </div>
    </>
  );

  // ── Render ────────────────────────────────────────────────────────────────

  if (step === 'soldout') {
    return (
      <>
        <style>{CSS}</style>
        <CheckoutNav />
        <InAppBrowserBanner />
        <div className="by-soldout-page">
          {/* Left — apology */}
          <div className="by-soldout-left">
            <div className="by-soldout-badge">
              <span className="by-soldout-badge-dot" />
              Sold Out
            </div>
            <div className="by-soldout-title">{activeKit?.name} is sold out.</div>
            <div className="by-soldout-kit">
              SOLUM {activeKit?.name} — {activeKit?.firstBoxPrice ? `£${activeKit.firstBoxPrice}` : ''} · One-Time Kit
            </div>
            <div className="by-soldout-apology">
              <div className="by-soldout-apology-head">
                {alternativeKit ? 'Another way to start your ritual.' : 'We are working on the next restock.'}
              </div>
              <div className="by-soldout-apology-body">
                {alternativeKit ? 'Choose the available kit below, or get notified when your original choice returns.' : 'Leave your details on the waitlist for an email when this kit returns.'}
              </div>
            </div>
            <AlternativeKitOffer kit={alternativeKit} onSwitch={switchKit} busy={loading} />
            {switchError && <p role="alert" className="co-error">{switchError}</p>}
            <div className="by-soldout-saved">
              {soldoutSaved && <div className="by-soldout-saved-tick">✓</div>}
              <div className="by-soldout-saved-text" aria-live="polite">
                {soldoutSaved ? <>
                  <strong>You're on the list.</strong>
                  We've saved your details and will email {form.email} when stock is back.
                </> : !waitlistRequested ? <>
                  <strong>Prefer {activeKit?.name}?</strong>
                  <p>Get an email when it returns. No payment required.</p>
                  <button type="button" className="co-back-btn" disabled={loading} onClick={joinSoldOutWaitlist}>Notify me when {activeKit?.name} returns</button>
                </> : loading ? <strong>Saving your details…</strong> : <>
                  <strong>We could not confirm your signup.</strong>
                  <p role="alert">{error}</p>
                  <button type="button" className="co-submit" onClick={joinSoldOutWaitlist}>Try again</button>
                  <button type="button" className="co-back-btn" onClick={() => { setError(''); setStep('details'); jumpTop(); }}>Change email</button>
                </>}
              </div>
            </div>
            <a href="/" className="by-soldout-home">← Back to bysolum.co.uk</a>
          </div>

          {/* Right — founder card */}
          <div className="by-soldout-right">
            <div className="by-founder-tag">From the Founder</div>
            <div className="by-founder-photo-wrap">
              <img src="/harsha.webp" alt="Harsha, Founder of SOLUM" className="by-founder-photo" />
              <span className="by-founder-status" />
            </div>
            <div className="by-founder-name">Harsha</div>
            <div className="by-founder-role">Founder · SOLUM</div>
            <div className="by-founder-message">
              "I'm genuinely sorry. You did everything right and we ran out. I built SOLUM because I believe
              in what it does — and running out of stock on people who want it is the worst feeling.
              I'm personally working on the restock. <em>Join the waitlist and we'll email you when it's ready.</em>"
            </div>
            <div className="by-founder-sig">— Harsha · harsha@bysolum.co.uk</div>
            <a
              href="https://instagram.com/bysolum.body"
              target="_blank"
              rel="noopener noreferrer"
              className="by-ig-btn"
            >
              <span className="by-ig-icon">
                <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
                  <circle cx="12" cy="12" r="5"/>
                  <circle cx="17.5" cy="6.5" r="1.5" fill="#fff" stroke="none"/>
                </svg>
              </span>
              <span className="by-ig-text">
                <span className="by-ig-handle">@bysolum.body</span>
                <span className="by-ig-sub">Follow for restock updates</span>
              </span>
            </a>
          </div>
        </div>
      </>
    );
  }

  if (step === 'payment' && clientSecret) {
    return (
      <>
        <style>{CSS}</style>
        <CheckoutNav />
        <InAppBrowserBanner />
        <Elements stripe={stripePromise} options={{ clientSecret, appearance: stripeAppearance }}>
          <div className="co-page">
            <div className="co-left">
              <BuyMobileHeader {...headerProps} />
              {!isDirectLanding && (
                <a className="co-back-btn" href={storefrontSectionHref('#kits')} style={{ marginTop: 0, marginBottom: 20 }}>
                  ← Back to kits
                </a>
              )}
              <ProgressBar step="payment" />
              <StepPayment
                activeKit={activeKit}
                order={order}
                price={price}
                payInfo={payInfo}
                form={form}
                source={source}
                onEditOrder={async () => { await leavePayment(); setQuantityEditorOpen(true); }}
                onRestart={leavePayment}
                onBack={leavePayment}
                onEditDetails={leavePayment}
              />
            </div>
            <BuyOrderSummary {...headerProps} />
          </div>
        </Elements>
      </>
    );
  }

  return (
    <>
      <style>{CSS}</style>
      <CheckoutNav />
      <div className="co-page">
        <div className="co-left">
          <BuyMobileHeader
            {...headerProps}
            onCta={step === 'details' ? scrollToForm : undefined}
            hideUntilScroll={step === 'details'}
            suppressed={step === 'details' && iabGate}
          />
          {!isDirectLanding && (
            <a className="co-back-btn" href={storefrontSectionHref('#kits')} style={{ marginTop: 0, marginBottom: 20 }} onClick={fromStorefront ? (event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigate(-1);
            } : undefined}>
              ← Back to kits
            </a>
          )}

          <>
              {/* Establish proof and the product promise without gating checkout. */}
              {step === 'details' && (
                <>
                  <BuyIntroduction kitId={selectedKit} />
                  {inventory?.[selectedKit]?.available !== false && <ChristmasDeliveryNotice showAfterCutoff />}
                  {source === 'gift' && <p className="co-price-sub">Sending it as a gift? Use their delivery address and your email for tracking.</p>}
                </>
              )}

              {/* Confirm the selected kit without reopening the whole decision. */}
              {step === 'details' && !kitPickerOpen && !quantityEditorOpen && order.items.length === 1 && (
                <BuyKitConfirmation
                  kit={KITS.find(kit => kit.id === order.items[0].kit_id)}
                  order={order}
                  prices={prices}
                  dispatch={iabGate || typeof window === 'undefined' || inventory?.[selectedKit]?.available === false ? null : dispatch}
                  arrival={arrival}
                  onChange={async () => { if (checkoutBusy) return; setLoading(true); try { assertPromoOrderEditable(); await retireExpressAttempt(); setKitPickerOpen(true); capture('kit_picker_expanded', { kit: selectedKit, source }); } catch (cause) { setError(cause.message); } finally { setLoading(false); } }}
                  disabled={checkoutBusy}
                  quantity={order.totalQuantity}
                  controls={quickControls}
                  otherKit={KITS.find(kit => !kit.comingSoon && !kit.hidden && kit.id !== order.items[0].kit_id)}
                />
              )}

              {step === 'details' && !kitPickerOpen && !quantityEditorOpen && order.items.length > 1 && (
                  <section className="kit-grouped-card" data-testid="kits-confirm" aria-label="Selected kits">
                    <header><strong>Your kits</strong>{MULTI_KIT_ENABLED && <button type="button" className="kit-order-link" disabled={checkoutBusy} onClick={openQuantityEditor}>Edit</button>}</header>
                    <KitOrderLines order={order} controls={quickControls} />
                    <div className="kit-order-total"><span>Total</span><strong><PriceComparison {...prices} /></strong></div>
                    <p className="co-price-sub">Free UK delivery</p>
                    {order.totalQuantity === 5 && <p className="kit-order-limit">Maximum 5 kits per order.</p>}
                  </section>
              )}
              {step === 'details' && !quantityEditorOpen && quickOrderError && <p className="co-error" role="alert">{quickOrderError}</p>}
              {step === 'details' && quantityEditorOpen && error && <p className="co-error" role="alert">{error}</p>}
              {step === 'details' && quantityEditorOpen && <KitQuantityEditor items={items} promo={promo} inventory={inventory} busy={checkoutBusy} onApply={applyItems} onCancel={() => setQuantityEditorOpen(false)} />}

              {step === 'details' && inventory?.[selectedKit]?.available === false && <>
                <p className="co-error">{activeKit?.name} is currently sold out.</p>
                <AlternativeKitOffer kit={alternativeKit} onSwitch={switchKit} busy={loading} />
                {switchError && <p role="alert" className="co-error">{switchError}</p>}
              </>}

              {step === 'details' && !kitPickerOpen && (
                <p className="co-price-sub"><a href="/terms#s7" target="_blank" rel="noreferrer">14-day returns · View conditions</a></p>
              )}

              {/* Explicit kit choices track AddToCart; loading the page does not. */}
              {step === 'details' && kitPickerOpen && (
                <div className="by-kits" data-testid="kit-selector">
                  {['ritual', 'ground'].map((id, i) => {
                    const kit = KITS.find(k => k.id === id);
                    const contentsCount = PRODUCTS.filter(p => kit.productNums.includes(p.num) && !p.comingSoon).length;
                    const kitOutcome = BUY_KIT_OUTCOMES[id];
                    return (
                      <div
                        key={id}
                        data-testid={`kit-${id}`}
                        className={`by-kit${selectedKit === id ? ' selected' : ''}`}
                        onClick={() => { selectSingleKit(id); trackAddToCart(id, guidedAttribution, { promo }); }}
                      >
                        {kit?.popular && <span className="by-kit-badge">Most Popular</span>}
                        {kit?.image && (
                          <img
                            src={kit.image.replace('.webp', '@600.webp')}
                            alt={`${kit.name} kit contents`}
                            className="by-kit-img"
                            loading={i === 0 ? 'eager' : 'lazy'}
                            fetchpriority={i === 0 ? 'high' : undefined}
                          />
                        )}
                        <div className="by-kit-name">{kit?.name}</div>
                        {id === 'ritual' && <span className="by-kit-award-label">Award-winning kit</span>}
                        <div className="by-kit-outcome">{kitOutcome?.label ?? kit?.outcome}</div>
                        <div className="by-kit-contents">{contentsCount} products in the box</div>
                        <p className="by-kit-contents">{id === 'ritual'
                          ? 'Everything in GROUND, plus Organic Argan Body Oil and the Clay Mixing Bowl.'
                          : 'The daily shower and weekly clay reset.'}</p>
                        <KitContentsList kit={kit} />


                        {isFirstBatch && (
                          inventory?.[id]?.count > 0 && inventory[id].count <= 30
                            ? <div className="by-kit-stock">Only {inventory[id].count} left in the first batch</div>
                            : <div className="by-kit-stock">First batch · only 250 kits made</div>
                        )}
                        <div className="by-kit-buyrow">
                          <div>

                            <div className="by-kit-price"><PriceComparison {...kitDisplayPrice(kit, promo)} /></div>
                            <div className="by-kit-price-label">one-time</div>
                            {isFirstBatch && (
                              <div className="by-kit-nextprice">£{id === 'ritual' ? 95 : 75} after this batch</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="by-kit-cta"
                            onClick={(e) => { e.stopPropagation(); selectSingleKit(id); trackAddToCart(id, guidedAttribution, { promo }); capture('buy_kit_cta_clicked', { kit: id, source }); scrollToForm(); }}
                          >
                            Buy {kit?.name} →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Demo loop: for cold visitors it sits right after the kit choice;
                  warm arrivals get it below the details form. */}
              {step === 'details' && kitPickerOpen && <details className="by-more"><summary>See how the ritual works</summary><MittDemo /></details>}

              {step === 'details' && !promo && (metaPromo.sharedOffer || canAddCode) && (
                <div className="meta-promo-inline">
                  {metaPromo.sharedOffer && <p role="status">
                    {offerPending ? 'Checking your offer…' : metaPromo.sharedOffer.retryable
                      ? 'We couldn’t verify your offer right now. Try again to keep your discount.'
                      : 'This offer is unavailable.'}
                  </p>}
                  {!offerPending && <div className="meta-promo-inline-actions">
                    {metaPromo.sharedOffer?.retryable && (
                      <button type="button" disabled={checkoutBusy} onClick={metaPromo.retryOffer}>Try offer again</button>
                    )}
                    {offerUnresolved && (
                      <button type="button" disabled={checkoutBusy} onClick={metaPromo.remove}>Remove offer</button>
                    )}
                    {canAddCode && (
                      <button type="button" disabled={checkoutBusy} onClick={() => metaPromo.reopen({ kit: kitPickerOpen ? undefined : selectedKit, email: form.email, useCode: true })}>
                        Add discount code
                      </button>
                    )}
                  </div>}
                </div>
              )}

              {step === 'details' && promo && <div className={metaPromo.welcome ? 'meta-promo-inline ph-no-capture' : 'meta-promo-inline'} data-testid="meta-promo-applied">
                <strong>{promo.valid ? (metaPromo.welcome ? `${promo.discount_percent}% saving applied` : `${promo.discount_percent}% applied to your entire order`) : 'Your personal offer needs checking'}</strong>
                {promo.shared ? <p>Offer code {promo.code}</p> : <><PromoCode code={promo.code} compact /><p>For {promo.email}</p></>}
                <MetaPromoSummary order={order} />
                {(promo.valid || heldExpressOrder) && <p className="meta-promo-confirmed-total">Order total <strong>£{price.toFixed(2)}</strong></p>}
                <PromoAvailability />
                {!promo.valid && <p role="alert">{heldExpressOrder ? 'Your reserved payment keeps its original price. To change it, remove the offer and review your order first.' : 'Your offer is unavailable or could not be verified. Remove it to review the full price before continuing.'}</p>}
                <button type="button" disabled={checkoutBusy} onClick={metaPromo.remove}>Remove offer</button>
                {metaPromo.error && <p role="alert">{metaPromo.error}</p>}
              </div>}

              {step === 'details' && !quantityEditorOpen && (
                <div className="by-express-wrap" ref={formStartRef} data-testid="express-checkout">
                  {!iabGate && (
                    <div className="by-card-choice">
                      <button type="button" onClick={focusCardForm}>Pay by card</button>
                    </div>
                  )}
                  {iabGate ? (
                    <IabCheckoutGate
                      key={`${kitSelectionParam(items)}:${order.promo?.code ?? "gross"}`}
                      kit={selectedKit}
                      kitName={order.totalQuantity > 1 ? order.label : (activeKit?.name ?? selectedKit)}
                      order={order}
                      price={price}
                      dispatch={typeof window === 'undefined' || inventory?.[selectedKit]?.available === false ? null : dispatch}
                      source={source}
                      onContinue={continueInApp}
                      expressReady={expressReady}
                      expressAvailable={expressAvailable}
                    >
                      {expressCheckoutElement}
                    </IabCheckoutGate>
                  ) : (
                    <>
                      {kitPickerOpen && <CheckoutDispatch dispatch={typeof window === 'undefined' || inventory?.[selectedKit]?.available === false ? null : dispatch} />}
                      <ExpressCheckoutIntro />
                      {expressCheckoutElement}
                      {expressAvailable && <ExpressCheckoutConsent />}
                    </>
                  )}
                </div>
              )}

              {step === 'details' && !iabGate && <ProgressBar step="details" />}

              {step === 'details' && pendingRecovery && <p className="meta-promo-inline" role="status" data-testid="pending-payment-recovery">We could not confirm your previous payment attempt. Your original order and details are restored. {pendingRecovery === 'express' ? 'Retry the same wallet with its original delivery details to recover that payment.' : 'Continue with these details and delivery address to recover that payment.'}</p>}

              {step === 'details' && !quantityEditorOpen && (
                <form ref={cardFormRef} className="by-card-form" tabIndex={-1} aria-labelledby="card-contact-heading" onFocus={trackCardFormStart} onSubmit={handleCardDetails} noValidate data-testid="details-form">
                  <h2 id="card-contact-heading" className="co-step-heading">Contact &amp; delivery</h2>
                  <div className="co-row">
                    <div className="co-field">
                      <label className="co-label" htmlFor="buy-card-first-name">First Name</label>
                      <input id="buy-card-first-name" className="co-input" type="text" value={form.first_name} onChange={onChange('first_name')} placeholder="James" autoComplete="given-name" data-testid="first-name" />
                    </div>
                    <div className="co-field">
                      <label className="co-label" htmlFor="buy-card-last-name">Last Name <span className="co-label-opt">optional</span></label>
                      <input id="buy-card-last-name" className="co-input" type="text" value={form.last_name} onChange={onChange('last_name')} placeholder="Smith" autoComplete="family-name" />
                    </div>
                  </div>

                  <div className="co-field">
                    <label className="co-label" htmlFor="buy-contact-email">Email</label>
                    <input id="buy-contact-email" className="co-input" type="email" value={form.email} onChange={onChange('email')} placeholder="james@example.com" autoComplete="email" data-testid="email" />
                  </div>

                  <div className="co-field">
                    <label className="co-label" htmlFor="buy-card-phone">Phone <span className="co-label-opt">optional · for delivery updates</span></label>
                    <input id="buy-card-phone" className="co-input" type="tel" value={form.phone} onChange={onChange('phone')} placeholder="+44 7700 900000" autoComplete="tel" data-testid="phone" />
                  </div>

                  <h3 className="co-step-heading">Delivery address</h3>
                  <p className="co-step-subhead">UK addresses only.</p>
                  <div className="co-field">
                    <label className="co-label" htmlFor="buy-card-line1">Address Line 1</label>
                    <input id="buy-card-line1" className="co-input" type="text" value={form.line1} onChange={onChange('line1')} placeholder="14 Example Street" autoComplete="address-line1" data-testid="line1" />
                  </div>
                  <div className="co-field">
                    <label className="co-label" htmlFor="buy-card-line2">Address Line 2 <span className="co-label-opt">optional</span></label>
                    <input id="buy-card-line2" className="co-input" type="text" value={form.line2} onChange={onChange('line2')} placeholder="Flat 2" autoComplete="address-line2" />
                  </div>
                  <div className="co-row">
                    <div className="co-field">
                      <label className="co-label" htmlFor="buy-card-city">City / Town</label>
                      <input id="buy-card-city" className="co-input" type="text" value={form.city} onChange={onChange('city')} placeholder="London" autoComplete="address-level2" data-testid="city" />
                    </div>
                    <div className="co-field">
                      <label className="co-label" htmlFor="buy-card-postcode">Postcode</label>
                      <input id="buy-card-postcode" className="co-input" type="text" value={form.postcode} onChange={onChange('postcode')} placeholder="SW1A 1AA" autoComplete="postal-code" style={{ textTransform: 'uppercase' }} data-testid="postcode" />
                    </div>
                  </div>
                  <div className="co-field">
                    <label className="co-label" htmlFor="buy-card-county">County <span className="co-label-opt">optional</span></label>
                    <input id="buy-card-county" className="co-input" type="text" value={form.county} onChange={onChange('county')} placeholder="Buckinghamshire" autoComplete="address-level1" />
                  </div>

                  <div className="co-ship-strip">
                    <span className="co-ship-strip-icon">📦</span>
                    <div className="co-ship-strip-text">
                      <span className="co-ship-strip-main">{deliverySummary(dispatch, arrival)}</span>
                      <span className="co-ship-strip-sub">{deliveryService} · Free</span>
                    </div>
                  </div>

                  {error && <div className="co-error" role="alert" data-testid="form-error">{error}</div>}
                  <button className="co-submit" type="submit" disabled={checkoutBusy || offerUnresolved} data-testid="continue-btn">
                    {loading ? 'Preparing payment…' : 'Continue to payment'}
                  </button>
                </form>
              )}
              {step === 'details' && !iabGate && !quantityEditorOpen && <InAppBrowserBanner variant="inline" />}
            </>
        </div>

        <BuyOrderSummary {...headerProps} />
      </div>
      <FounderChat />
    </>
  );
}
