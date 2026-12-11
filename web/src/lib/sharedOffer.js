const STORAGE_KEY = 'solum_shared_offer';

export function normalizeSharedOfferCode(value) {
  const code = value?.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,31}$/.test(code ?? '') && !/^(BF-|WELCOME-|REDEMPTION-)/.test(code) ? code : null;
}

export function sharedOfferCode(search) {
  const values = new URLSearchParams(search).getAll('offer');
  return values.length === 1 ? normalizeSharedOfferCode(values[0]) : null;
}

export function readSharedOfferCode() {
  try { return normalizeSharedOfferCode(sessionStorage.getItem(STORAGE_KEY)); }
  catch { return null; }
}

export function saveSharedOfferCode(code) {
  try {
    if (code) sessionStorage.setItem(STORAGE_KEY, code);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* The link still works without session storage. */ }
}
