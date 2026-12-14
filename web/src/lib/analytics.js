import { getLandingExperience } from './landingExperience.js';
import { detectInAppBrowser } from './inAppBrowser';
import { readCookie, deriveFbc, newEventId } from './metaCapi.js';
import { isAutomatedBrowser } from './analyticsEnvironment.js';

const KEY  = import.meta.env.VITE_POSTHOG_KEY;
const HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com';
const ANALYTICS_DISABLED = isAutomatedBrowser();
const earlyEvents = [];
let posthog;
let analyticsReady;
let analyticsFailed = false;
let forwardedDistinctId;

export function initAnalytics() {
  if (!ANALYTICS_DISABLED) getMetaIds();
  if (!KEY || ANALYTICS_DISABLED) return;
  if (analyticsReady) return analyticsReady;

  // Session continuity across an in-app-browser break-out: if we were reopened
  // in the system browser with a forwarded distinct_id, bootstrap PostHog with
  // it so this visit is the same person, not a new one.
  let bootstrap;
  try {
    const forwarded = new URLSearchParams(window.location.search).get('distinct_id');
    if (forwarded) {
      forwardedDistinctId = forwarded;
      bootstrap = { distinctID: forwarded };
    }
  } catch { /* no-op */ }

  // Remove distinct_id from the address bar before posthog.init so the initial
  // $pageview does not record it in $current_url.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('distinct_id')) {
      url.searchParams.delete('distinct_id');
      window.history.replaceState(window.history.state, '', url.toString());
    }
  } catch { /* no-op */ }

  const landingUrl = window.location.href;
  const landingExperience = getLandingExperience();
  analyticsReady = new Promise(resolve => {
    const timer = setTimeout(start, document.readyState === 'complete' ? 0 : 1200);
    function start() {
      clearTimeout(timer);
      window.removeEventListener('load', start);
      resolve(loadPostHog(bootstrap, landingUrl, landingExperience).catch(() => {
        analyticsFailed = true;
        earlyEvents.length = 0;
      }));
    }
    if (document.readyState !== 'complete') window.addEventListener('load', start, { once: true });
  });
  return analyticsReady;
}

function commerceAnalyticsUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//.test(value)) return value;
  try {
    const url = new URL(value);
    url.searchParams.delete('payment_intent_client_secret');
    if (url.pathname === '/buy' && url.searchParams.get('from') === 'basket') url.searchParams.delete('payment');
    return url.href;
  } catch { return value; }
}

function redactPaymentUrls(properties) {
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return properties;
  return Object.fromEntries(Object.entries(properties).map(([key, value]) => [
    key,
    key === '$set' || key === '$set_once' ? redactPaymentUrls(value) : commerceAnalyticsUrl(value),
  ]));
}

async function loadPostHog(bootstrap, landingUrl, landingExperience) {
  ({ default: posthog } = await import('posthog-js'));
  posthog.init(KEY, {
    api_host: HOST,
    ui_host: 'https://eu.posthog.com',
    autocapture: true,
    // 'history_change' captures the initial load AND SPA route changes. Plain
    // `true` only fires $pageview on hard loads, so client-side navigations to
    // /buy, /product/* etc. were never counted (Web Analytics undercounted them).
    capture_pageview: 'history_change',
    capture_pageleave: true,
    capture_performance: { web_vitals: true },
    // Includes automatic pageviews and clicks as well as explicit funnel events.
    before_send: (event) => {
      if (event) event.properties = redactPaymentUrls({ ...event.properties, ...getLandingExperience() });
      return event;
    },
    person_profiles: 'identified_only',
    // Surveys: none configured — skip the surveys.js fetch entirely.
    disable_surveys: true,
    // Recorder (52KB) stays off the first-paint path; started below at
    // window load or 4s, whichever comes first. Sessions shorter than that
    // get no replay (accepted trade-off, spec 2026-07-07).
    disable_session_recording: true,
    session_recording: {
      maskAllInputs: false,
      maskInputOptions: { password: true, creditCard: true },
    },
    persistence: 'localStorage',
    ...(bootstrap ? { bootstrap } : {}),
  });

  // Tag every event with the in-app browser (Instagram/TikTok/etc.) so we can
  // segment sessions that can't show Apple Pay / Google Pay wallet buttons.
  // $browser can't distinguish these — the webview reports itself as Safari/Chrome.
  const iab = detectInAppBrowser();
  posthog.register({ in_app_browser: iab, is_in_app_browser: iab !== 'none' });

  if (window.location.href !== landingUrl) {
    const landing = new URL(landingUrl);
    posthog.capture('$pageview', { ...landingExperience, $current_url: landingUrl, $pathname: landing.pathname, $referrer: document.referrer });
  }
  for (const send of earlyEvents.splice(0)) send(posthog);

  // Start the session recorder off the critical path: window load or 4s,
  // whichever comes first (load can fire late on slow phones — it waits on
  // every image — and we still want a replay for any session worth watching).
  let recorderStarted = false;
  const startRecorder = () => {
    if (recorderStarted) return;
    recorderStarted = true;
    posthog.startSessionRecording();
  };
  if (document.readyState === 'complete') setTimeout(startRecorder, 0);
  else window.addEventListener('load', startRecorder, { once: true });
  setTimeout(startRecorder, 4000);
}

function withPostHog(send) {
  if (!KEY || ANALYTICS_DISABLED || analyticsFailed) return;
  if (posthog?.__loaded) return send(posthog);
  if (earlyEvents.length >= 100) earlyEvents.shift();
  earlyEvents.push(send);
}

export function capture(event, props = {}) {
  const properties = { ...getLandingExperience(), ...props };
  if (!posthog?.__loaded && !properties.$current_url) properties.$current_url = globalThis.window?.location.href;
  withPostHog(sdk => sdk.capture(event, properties));
}

// Call after a user signs in or is identified (checkout, account page)
export function identify(userId, traits = {}) {
  withPostHog(sdk => sdk.identify(userId, traits));
}

export function getPostHogDistinctId() {
  return posthog?.__loaded ? posthog.get_distinct_id() : forwardedDistinctId;
}

const IS_PROD = !ANALYTICS_DISABLED &&
  typeof window !== 'undefined' &&
  /^(www\.)?bysolum\.(com|co\.uk)\.?$/.test(window.location.hostname);

function fbq(...args) {
  if (IS_PROD && window.fbq) window.fbq(...args);
}

// ─── Meta CAPI relay ─────────────────────────────────────────────────────────
// Mirrors AddToCart / InitiateCheckout / ViewContent server-side so Meta still
// receives them when iOS/ad-blockers kill the pixel. Pixel + relay share an
// eventID so Meta dedupes to the union. Purchase is relayed by stripe-webhook.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

function sendMetaCapi(eventName, eventId, payload = {}) {
  if (!IS_PROD || !SUPABASE_URL) return;
  const { fbp, fbc } = getMetaIds();
  try {
    fetch(`${SUPABASE_URL}/functions/v1/meta-capi-relay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({
        event_name: eventName,
        event_id: eventId,
        source_url: commerceAnalyticsUrl(window.location.href),
        fbp,
        fbc,
        ...payload,
      }),
      keepalive: true, // survives the SPA nav right after a kit CTA click
    }).catch(() => {});
  } catch { /* fire-and-forget — never break the UI for tracking */ }
}

let retainedMetaIds;
const META_ATTRIBUTION_KEY = 'solum_meta_attribution_v1';
const boundedMetaId = value => typeof value === 'string' && value.length <= 500 && !/\s/.test(value) ? value || undefined : undefined;

export function getMetaIds() {
  let params;
  try { params = new URLSearchParams(window.location.search); } catch { params = new URLSearchParams(); }
  if (!retainedMetaIds) {
    try { retainedMetaIds = JSON.parse(sessionStorage.getItem(META_ATTRIBUTION_KEY) ?? '{}') ?? {}; } catch { retainedMetaIds = {}; }
  }
  let cookieFbc, cookieFbp;
  try { cookieFbc = boundedMetaId(readCookie('_fbc')); cookieFbp = boundedMetaId(readCookie('_fbp')); } catch { /* Ignore malformed cookies. */ }
  const click = boundedMetaId(params.get('fbclid'));
  const bridgeFbc = boundedMetaId(params.get('fbc'));
  const bridgeFbp = boundedMetaId(params.get('fbp'));
  let fbc = bridgeFbc;
  if (!fbc && click) {
    fbc = retainedMetaIds.fbclid === click ? boundedMetaId(retainedMetaIds.fbc) : undefined;
    fbc ||= cookieFbc?.endsWith(`.${click}`) ? cookieFbc : deriveFbc(null, click);
  }
  fbc ||= boundedMetaId(retainedMetaIds.fbc) || cookieFbc;
  const fbp = bridgeFbp || boundedMetaId(retainedMetaIds.fbp) || cookieFbp;
  retainedMetaIds = { fbc, fbp, fbclid: click || retainedMetaIds.fbclid };
  try { sessionStorage.setItem(META_ATTRIBUTION_KEY, JSON.stringify(retainedMetaIds)); } catch { /* Keep the in-memory copy when storage is blocked. */ }
  return { fbp, fbc };
}

// eventId must be unique per lead — allows Meta to deduplicate if CAPI is ever added
export function fbLead(eventId, email) {
  const userData = email ? { em: email.trim().toLowerCase() } : {};
  fbq('track', 'Lead', userData, { eventID: eventId });
}

// Fires when someone lands on the /buy page and views kit options.
// content_ids must match the Meta catalog item id (kit id: 'ground' | 'ritual').
export function fbViewContent(kitId, value = kitId === 'ground' ? 65 : 85) {
  const eventId = newEventId();
  fbq('track', 'ViewContent', { content_ids: [kitId], content_type: 'product', content_name: kitId, value, currency: 'GBP' }, { eventID: eventId });
  sendMetaCapi('ViewContent', eventId, { kit_id: kitId, value });
}

// Pixel and CAPI use the same amount and item quantities for an explicit addition.
export function fbAddToCart(kitId, kitName, value, quantity = 1) {
  const eventId = newEventId();
  const contents = [{ id: kitId, quantity, item_price: Math.round(value * 100 / quantity) / 100 }];
  fbq('track', 'AddToCart', { content_name: kitName, content_ids: [kitId], content_type: 'product', contents, num_items: quantity, value, currency: 'GBP' }, { eventID: eventId });
  sendMetaCapi('AddToCart', eventId, { kit_id: kitId, kit_name: kitName, contents, value });
}

function metaOrderFields(kitId, items) {
  return items?.length ? {
    content_ids: items.map(item => item.kit_id ?? item.id), content_type: 'product',
    contents: items.map(item => ({ id: item.kit_id ?? item.id, quantity: item.quantity, item_price: item.unit_amount_pence / 100 })),
    num_items: items.reduce((sum, item) => sum + item.quantity, 0),
  } : { content_ids: [kitId], content_type: 'product', content_name: kitId };
}

const initiatedMetaPayments = new Set();

export function fbInitiateCheckout(kitId, value, contact = {}, items, paymentReference) {
  if (!IS_PROD) return;
  const eventId = paymentReference ? `ic_${paymentReference}` : newEventId();
  if (paymentReference) {
    const key = `solum_meta_started_${paymentReference}`;
    if (initiatedMetaPayments.has(eventId)) return;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* Keep the in-memory guard when storage is unavailable. */ }
    initiatedMetaPayments.add(eventId);
  }
  const { contents, ...orderFields } = metaOrderFields(kitId, items);
  fbq('track', 'InitiateCheckout', { num_items: 1, ...orderFields, ...(contents && { contents }), value, currency: 'GBP' }, { eventID: eventId });
  sendMetaCapi('InitiateCheckout', eventId, contents ? { contents, value } : {
    kit_id: kitId, value, email: contact.email || undefined, phone: contact.phone || undefined,
  });
}

// Stripe's payment ID matches the server conversion for deduplication.
export function fbPurchase(kitId, value, eventId, items) {
  fbq('track', 'Purchase', { ...metaOrderFields(kitId, items), value, currency: 'GBP' }, { eventID: eventId });
}

export function fbQualifiedVisit(reason) {
  const eventId = newEventId();
  fbq('trackCustom', 'QualifiedVisit', { reason }, { eventID: eventId });
  sendMetaCapi('QualifiedVisit', eventId, { reason });
}

// ─── Google Ads (gtag) helpers ───────────────────────────────────────────────

const GADS_ID = 'AW-18320153611';
// Conversion label from the Purchase conversion action's event snippet in
// Google Ads (the part after the slash in send_to). Empty = conversion send
// is disabled; the base tag still captures gclid site-wide.
const GADS_PURCHASE_LABEL = 'UOVYCN-U7c8cEIu43Z9E';

// Fires on SuccessPage — transactionId is the Stripe PaymentIntent ID (dedup).
// Email powers Enhanced Conversions (allow_enhanced_conversions is on in the
// base config; Google hashes the value client-side).
export function gadsPurchase(value, transactionId, email) {
  if (!IS_PROD || typeof window.gtag !== 'function' || !GADS_PURCHASE_LABEL) return;
  if (email) window.gtag('set', 'user_data', { email: email.trim().toLowerCase() });
  window.gtag('event', 'conversion', {
    send_to: `${GADS_ID}/${GADS_PURCHASE_LABEL}`,
    value,
    currency: 'GBP',
    transaction_id: transactionId,
  });
}

// ─── TikTok Pixel helpers ────────────────────────────────────────────────────

function ttq(method, ...args) {
  if (IS_PROD && window.ttq) window.ttq[method](...args);
}

// Call after we know the user's email (checkout delivery step, success page)
export function ttqIdentify(email) {
  if (IS_PROD && window.ttq) {
    window.ttq.identify({ email: email.trim().toLowerCase() });
  }
}

// User selects a kit card
export function ttqAddToCart(kitId, kitName, value) {
  ttq('track', 'AddToCart', { content_id: kitId, content_name: kitName, value, currency: 'GBP', content_type: 'product' });
}

function tiktokOrderFields(kitId, kitName, items) {
  return items?.length ? {
    contents: items.map(item => ({ content_id: item.kit_id ?? item.id, content_name: item.name ?? item.kit_id?.toUpperCase(), quantity: item.quantity, price: item.unit_amount_pence / 100 })), content_type: 'product',
  } : { content_id: kitId, content_name: kitName, content_type: 'product' };
}

// Payment form mounts — strong intent signal.
export function ttqAddPaymentInfo(kitId, kitName, value, items) {
  ttq('track', 'AddPaymentInfo', { ...tiktokOrderFields(kitId, kitName, items), value, currency: 'GBP' });
}
export function ttqPlaceAnOrder(kitId, kitName, value, eventId, items) {
  ttq('track', 'PlaceAnOrder', { ...tiktokOrderFields(kitId, kitName, items), value, currency: 'GBP' }, { event_id: eventId });
}
export function ttqViewContent(kitId, kitName, value) {
  ttq('track', 'ViewContent', { content_id: kitId, content_name: kitName, value, currency: 'GBP', content_type: 'product' });
}
export function ttqInitiateCheckout(kitId, kitName, value, items) {
  ttq('track', 'InitiateCheckout', { ...tiktokOrderFields(kitId, kitName, items), value, currency: 'GBP' });
}
export function ttqCompletePayment(kitId, kitName, value, eventId, items) {
  ttq('track', 'CompletePayment', { ...tiktokOrderFields(kitId, kitName, items), value, currency: 'GBP' }, { event_id: eventId });
}

// Custom TikTok event — e.g. QualifiedVisit
export function ttqTrack(event, props = {}) {
  ttq('track', event, props);
}

// TikTok match signals for server-side Events API (CAPI):
//  - ttclid: click id from the ad URL (?ttclid=). Persisted so it survives the
//    navigation from landing page to checkout.
//  - ttp: first-party cookie set by the TikTok pixel.
// Returns undefined for absent values so they drop cleanly from JSON payloads.
export function getTikTokIds() {
  let ttclid;
  let ttp;
  try {
    const params = new URL(window.location.href).searchParams;
    const fromUrl = params.get('ttclid');
    const ttpFromUrl = params.get('ttp');
    if (fromUrl) localStorage.setItem('ttclid', fromUrl);
    if (ttpFromUrl) localStorage.setItem('ttp', ttpFromUrl);
    ttclid = fromUrl || localStorage.getItem('ttclid') || undefined;
    ttp = ttpFromUrl || readCookie('_ttp') || localStorage.getItem('ttp') || undefined;
  } catch { /* ignore */ }
  return { ttclid, ttp: ttp || readCookie('_ttp') || undefined };
}
