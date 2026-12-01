import { sharedOfferCode } from './sharedOffer.js';
import { LEGACY_STOREFRONT_HASHES } from './storefrontPath.js';

const DEV_HOST = 'dev.d3pa095gzazg3c.amplifyapp.com';
const CAMPAIGN_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'fbclid', 'ttclid', 'gclid', 'wbraid', 'gbraid', 'awc', 'ref',
];

const productionGuideEnabled = import.meta.env.VITE_GUIDED_LANDING_ENABLED === 'true';

export function isCanonicalStorefrontHost(hostname) {
  return /^(www\.)?bysolum\.co\.uk$/.test(hostname ?? '');
}

export function guidedLandingEnabled({ hostname, pathname }, localDevelopment = import.meta.env.DEV, productionEnabled = productionGuideEnabled) {
  if (pathname !== '/') return false;
  const environment = guidedEnvironment(hostname);
  return environment === 'dev' || (localDevelopment && environment === 'local') || (productionEnabled && isCanonicalStorefrontHost(hostname));
}

export function legacyStorefrontHref(location) {
  if (guidedLandingEnabled(location) && LEGACY_STOREFRONT_HASHES.includes(location.hash)) {
    return `/full${location.search}${location.hash}`;
  }
  return null;
}

export function storefrontSectionHref(hash, hostname = globalThis.window?.location.hostname, productionEnabled = productionGuideEnabled) {
  return `${guidedLandingEnabled({ hostname, pathname: '/' }, import.meta.env.DEV, productionEnabled) ? '/full' : '/'}${hash}`;
}

export function guidedEnvironment(hostname) {
  if (hostname === DEV_HOST) return 'dev';
  if (['localhost', '127.0.0.1'].includes(hostname)) return 'local';
  if (/^(www\.)?bysolum\.(co\.uk|com)\.?$/.test(hostname ?? '')) return 'production';
  return 'other';
}

export function guidedWelcomeKitDestination(search, kit, gift = false) {
  const url = new URL(guidedDestination('/', search), `https://${DEV_HOST}`);
  url.searchParams.set('welcome_kit', kit);
  if (gift) url.searchParams.set('gift', '1');
  return url.pathname + url.search;
}

export function guidedDestination(pathname, search, { hash = '', kit } = {}) {
  const incoming = new URLSearchParams(search);
  const params = new URLSearchParams();
  for (const key of CAMPAIGN_PARAMS) {
    const value = incoming.get(key);
    if (value) params.set(key, value);
  }
  if (incoming.get('source') === 'aw') params.set('source', 'aw');
  const offer = sharedOfferCode(incoming);
  if (offer) params.set('offer', offer);
  if (kit) params.set('kit', kit);
  return pathname + (params.size ? `?${params}` : '') + hash;
}
