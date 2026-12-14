import { initialRouteComponent, liveBasketCheckout, productBasketPreviewEnabled, routeLoaders } from './lib/routeLoaders.js';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { Component, Fragment, lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { legacyStorefrontHref } from './lib/guidedLanding.js';
import { WIZARD_PATH } from './lib/storefrontPath.js';
import { initQualifiedVisitTracker } from './lib/qualifiedVisitTracker';
import { capture, getTikTokIds } from './lib/analytics';
import { captureAwinAttribution } from './lib/awinAttribution';
import { captureLandingAwc } from './lib/awinCookieBridge';
import { ensureAwinMasterTag, hasAwinMasterTag, mustReloadWithoutAwin, shouldLoadAwinMasterTag } from './lib/awinMasterTag';
import MetaPromoProvider from './components/metaPromo/MetaPromoProvider.jsx';
import { ProductBasketProvider, useProductBasketPreview } from './components/ProductBasketPreview.jsx';
import { basketBuyHref } from './lib/productBasket.js';
import { BUY_FROM_SITE, isDirectBuyShop } from './lib/buyLanding.js';
import { multiKitCheckoutEnabled } from './lib/kitOrder.js';
import OfferBar from './components/OfferBar.jsx';
import RouteMetadata from './seo/RouteMetadata.jsx';
import './styles/global.css';

// The initial document's route has already downloaded before the app mounts.
function lazyRoute(load) {
  const LazyPage = lazy(load);
  return function RoutePage(props) {
    const Page = initialRouteComponent(load) ?? LazyPage;
    return <Page {...props} />;
  };
}

const FullSite = lazyRoute(routeLoaders.home);
const GuidedShowerPage = lazyRoute(routeLoaders.guided);
const WelcomePage = lazyRoute(routeLoaders.welcome);
const CheckoutPage = lazyRoute(routeLoaders.checkout);
const SuccessPage = lazyRoute(routeLoaders.success);
const AccountPage = lazyRoute(routeLoaders.account);
const NotFoundPage = lazyRoute(routeLoaders.notFound);
const ConfirmPage = lazyRoute(routeLoaders.confirm);
const RitualPage = lazyRoute(routeLoaders.ritual);
const GuidePage = lazyRoute(routeLoaders.guide);
const GuideArticle = lazyRoute(routeLoaders.guideArticle);
const TermsPage = lazyRoute(routeLoaders.terms);
const ContactPage = lazyRoute(routeLoaders.contact);
const PrivacyPage = lazyRoute(routeLoaders.privacy);
const CreatorsApplyPage = lazyRoute(routeLoaders.creators);
const BuyPage = lazyRoute(routeLoaders.buy);
const GiftPage = lazyRoute(routeLoaders.gift);
const EmailPreviewPage = lazyRoute(routeLoaders.emailPreview);
const ProductPage = lazyRoute(routeLoaders.product);
const ProductsPage = lazyRoute(routeLoaders.products);
const AwardsPage = lazyRoute(routeLoaders.awards);
const BuyShopPage = productBasketPreviewEnabled ? lazyRoute(routeLoaders['buy/shop']) : null;
const ProductBasketPage = productBasketPreviewEnabled ? lazyRoute(routeLoaders.basket) : null;
const ProductBasketCheckout = productBasketPreviewEnabled ? lazyRoute(routeLoaders['basket/checkout']) : null;
const ProductBasketReceipt = productBasketPreviewEnabled ? lazyRoute(routeLoaders['basket/receipt']) : null;
const PreviewProvider = productBasketPreviewEnabled ? ProductBasketProvider : Fragment;

// Auth pages that handle their own session callbacks — do not redirect these.
const AUTH_DESTINATIONS = ['/account'];

// Old kit URLs (/kit/ground, /kit/ritual) still live in past ad destinations and
// bio links; they hit the * catch-all and soft-404. Redirect them to /buy,
// keeping any attribution params (utm_*, fbclid) the old link carried.
function KitRedirect() {
  const { kitId } = useParams();
  if (!['ground', 'ritual'].includes(kitId)) return <NotFoundPage />;
  const search = new URLSearchParams(window.location.search);
  search.set('kit', kitId);
  return <Navigate to={{ pathname: '/buy', search: `?${search.toString()}` }} replace />;
}

// If Supabase drops auth tokens on the wrong page, forward to /account.
// AUTH_DESTINATIONS handle their own session callbacks and are excluded.
function AuthRedirectGuard() {
  useEffect(() => {
    const hash   = window.location.hash
    const params = new URLSearchParams(window.location.search)
    const isAuthCallback = hash.includes('access_token') || hash.includes('error_description') || params.has('code')
    if (isAuthCallback && !AUTH_DESTINATIONS.includes(window.location.pathname)) {
      window.location.replace('/account' + window.location.hash)
    }
  }, [])
  return null
}

function AwinMasterTagGate({ children }) {
  const { pathname } = useLocation()
  const isolate = mustReloadWithoutAwin({ pathname, masterTagPresent: hasAwinMasterTag() })

  useLayoutEffect(() => {
    if (isolate) {
      window.location.replace(window.location.href)
      return
    }
    if (shouldLoadAwinMasterTag({
      hostname: window.location.hostname,
      pathname,
      webdriver: navigator.webdriver,
    })) ensureAwinMasterTag(document)
  }, [isolate, pathname])

  return isolate ? null : children
}

// If the guided route cannot load, the existing site stays available.
class GuidedLandingBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <Navigate to="/" replace /> : this.props.children;
  }
}

function LegacyFullRedirect() {
  const location = useLocation();
  return <Navigate to={legacyStorefrontHref(location)} state={location.state} replace />;
}

class StorefrontRouteBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <main className="product-basket-page">
        <h1>{this.props.title} couldn’t load</h1>
        <button className="product-basket-continue" type="button" onClick={() => window.location.reload()}>Try again</button>
      </main>;
    }
    return this.props.children;
  }
}

function StorefrontEntry({ title, children }) {
  const { pathname, search } = useLocation();
  return <StorefrontRouteBoundary title={title} key={pathname + search}>
    <Suspense fallback={<main className="product-basket-page"><p role="status">Loading {title.toLowerCase()}…</p></main>}>
      {children}
    </Suspense>
  </StorefrontRouteBoundary>;
}

function BuyLanding() {
  const preview = useProductBasketPreview();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (!preview) return <BuyPage />;
  if (isDirectBuyShop(params)) return <BuyShopPage />;
  if (params.get('from') !== 'basket') return <BuyPage />;

  const payment = params.get('payment');
  if (payment) return <ProductBasketReceipt id={payment} />;
  const { order } = preview;
  if (!order.quantity || params.get('edit') === 'basket') return <ProductBasketPage />;
  const kitsOnly = order.items.every(item => item.isKit);
  if (!kitsOnly || (order.quantity > 1 && (liveBasketCheckout || !multiKitCheckoutEnabled()))) return <ProductBasketCheckout />;

  const basketKitItems = order.items.map(item => ({ kit_id: item.id, quantity: item.quantity }));
  return <BuyPage key={JSON.stringify(basketKitItems)} basketKitItems={basketKitItems} />;
}

function LegacyBasketRedirect({ edit = false }) {
  const { search } = useLocation();
  return <Navigate to={basketBuyHref(search, { edit })} replace state={BUY_FROM_SITE} />;
}

export default function App() {
  useEffect(() => { initQualifiedVisitTracker(); }, []);

  // Capture affiliate/ad attribution (Awin awc, TikTok ttclid) on first landing,
  // on ANY page, so it survives internal navigation to /buy.
  useEffect(() => {
    captureLandingAwc(window.location.search);
    captureAwinAttribution();
    getTikTokIds();
  }, []);

  // Canonical buy-intent event: record EVERY click that sends the visitor to
  // /buy, site-wide, via delegation — covers <a href="/buy..."> links and any
  // element marked data-buy-cta (buttons that navigate() programmatically).
  // New CTAs are tracked automatically; nothing needs per-component wiring.
  useEffect(() => {
    const onClick = (e) => {
      const el = e.target.closest?.('a[href^="/buy"], [data-buy-cta]');
      if (!el) return;
      const href = el.getAttribute('href') || el.dataset.buyCta || '/buy';
      let kit = null;
      try { kit = new URLSearchParams(href.split('?')[1] || '').get('kit'); } catch { /* no-op */ }
      const section = el.closest('section[id], [data-track]');
      capture('buy_cta_clicked', {
        placement: section?.dataset?.track || section?.id || 'page',
        page: window.location.pathname,
        kit,
        href,
        cta_text: (el.innerText || '').trim().slice(0, 60),
      });
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);
  return (
    <BrowserRouter>
      <AwinMasterTagGate>
      <MetaPromoProvider>
      <PreviewProvider>
      <RouteMetadata />
      <OfferBar />
      <AuthRedirectGuard />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<FullSite />} />
          <Route path="/full" element={<LegacyFullRedirect />} />
          <Route path={WIZARD_PATH} element={<GuidedLandingBoundary><GuidedShowerPage /></GuidedLandingBoundary>} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/buy" element={<StorefrontEntry title="Checkout"><BuyLanding /></StorefrontEntry>} />
          <Route path="/gift" element={<GiftPage />} />
          <Route path="/awards" element={<AwardsPage />} />
          <Route path="/success" element={<SuccessPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/ritual" element={<RitualPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/guide/:slug" element={<GuideArticle />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/confirm" element={<ConfirmPage />} />
          <Route path="/creators" element={<CreatorsApplyPage />} />
          <Route path="/email-preview" element={<EmailPreviewPage />} />
          <Route path="/product/:slug" element={<StorefrontEntry title="This product"><ProductPage /></StorefrontEntry>} />
          <Route path="/products" element={<StorefrontEntry title="Products"><ProductsPage /></StorefrontEntry>} />
          {productBasketPreviewEnabled && <Route path="/basket" element={<LegacyBasketRedirect edit />} />}
          {productBasketPreviewEnabled && <Route path="/basket/checkout" element={<LegacyBasketRedirect />} />}
          <Route path="/kit/:kitId" element={<KitRedirect />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      </PreviewProvider>
      </MetaPromoProvider>
      </AwinMasterTagGate>
    </BrowserRouter>
  );
}
