const DEV_HOST = 'dev.d3pa095gzazg3c.amplifyapp.com';
const CAMPAIGN_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'fbclid', 'ttclid', 'gclid', 'wbraid', 'gbraid', 'awc', 'ref',
];

export function guidedLandingEnabled({ hostname, pathname, hash }, localDevelopment = import.meta.env.DEV) {
  if (pathname !== '/' || hash) return false;
  return hostname === DEV_HOST || (localDevelopment && ['localhost', '127.0.0.1'].includes(hostname));
}

export function guidedDestination(pathname, search, { hash = '', kit } = {}) {
  const incoming = new URLSearchParams(search);
  const params = new URLSearchParams();
  for (const key of CAMPAIGN_PARAMS) {
    const value = incoming.get(key);
    if (value) params.set(key, value);
  }
  if (incoming.get('source') === 'aw') params.set('source', 'aw');
  if (kit) params.set('kit', kit);
  return pathname + (params.size ? `?${params}` : '') + hash;
}
