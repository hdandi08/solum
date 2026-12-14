import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { loadInitialRoute } from './lib/routeLoaders.js'
import { restoreBuyHandoff } from './lib/buyLanding.js'
import { legacyStorefrontHref } from './lib/guidedLanding.js'
import { initAnalytics } from './lib/analytics.js'

// A tab left open across a deployment can retain URLs for retired page chunks.
window.addEventListener('vite:preloadError', event => {
  const { pathname } = window.location;
  if (!/^\/(?:buy|basket|products?)(?:\/|$)/.test(pathname)) return;
  const key = `solum_storefront_asset_recovery:${pathname}`;
  try {
    const previous = Number(window.sessionStorage.getItem(key));
    if (Date.now() - previous < 60_000) return;
    window.sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

initAnalytics();

const root = document.getElementById('root')
const legacyHref = legacyStorefrontHref(window.location)
if (legacyHref) window.history.replaceState(window.history.state, '', legacyHref)
restoreBuyHandoff()
if (window.location.pathname === '/buy' && new URLSearchParams(window.location.search).get('from') !== 'basket') {
  void import('./lib/stripe.js').catch(() => {})
}
const mount = () => createRoot(root).render(<StrictMode><App /></StrictMode>)
loadInitialRoute(window.location.pathname, window.location.search).then(mount, mount)
