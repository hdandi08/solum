import { sharedOfferCode } from './sharedOffer.js';
import { GUIDED_PREVIEW_HOST, WIZARD_PATH } from './storefrontPath.js';

const CAMPAIGN_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'fbclid', 'ttclid', 'gclid', 'wbraid', 'gbraid', 'awc', 'ref',
];

export function isCanonicalStorefrontHost(hostname) {
  return /^(www\.)?bysolum\.co\.uk$/.test(hostname ?? '');
}

export function isWizardPath(pathname) {
  return pathname.replace(/\/+$/, '') === WIZARD_PATH;
}

export function legacyStorefrontHref({ pathname, search = '', hash = '' }) {
  return pathname.replace(/\/+$/, '') === '/full' ? `/${search}${hash}` : null;
}

export function storefrontSectionHref(hash) {
  return `/${hash}`;
}

export function guidedEnvironment(hostname) {
  if (hostname === GUIDED_PREVIEW_HOST) return 'dev';
  if (['localhost', '127.0.0.1'].includes(hostname)) return 'local';
  if (/^(www\.)?bysolum\.(co\.uk|com)\.?$/.test(hostname ?? '')) return 'production';
  return 'other';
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
