import { isDirectBuyShop } from './buyLanding.js';
import { GUIDED_PREVIEW_HOST, WIZARD_PATH } from './storefrontPath.js';

let initialLoad;
let initialPage;
export const liveBasketCheckout = /^(www\.)?bysolum\.(co\.uk|com)$/.test(globalThis.window?.location.hostname ?? '')
  && import.meta.env.VITE_PRODUCT_BASKET_CHECKOUT_ENABLED === 'true'
  && import.meta.env.VITE_SUPABASE_URL === 'https://gvfptmjluxpngfjendbi.supabase.co'
  && /^pk_live_/.test(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ?? '');
export const productBasketPreviewEnabled = liveBasketCheckout || (import.meta.env.DEV && import.meta.env.VITE_PRODUCT_BASKET_PREVIEW_DISABLED !== 'true')
  || (globalThis.window?.location.hostname === GUIDED_PREVIEW_HOST
    && import.meta.env.VITE_SUPABASE_URL === 'https://rodvvmfzkyjsqbufkjbc.supabase.co'
    && /^pk_test_/.test(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ?? ''));

// Share initial-page preloading and React.lazy's loader to keep useful static
// HTML on screen while its interactive route chunk downloads.
export const routeLoaders = {
  home: () => import('../pages/FullSite.jsx'),
  guided: () => import('../pages/GuidedShowerPage.jsx'),
  welcome: () => import('../pages/WelcomePage.jsx'),
  buy: () => import('../pages/BuyPage.jsx'),
  gift: () => import('../pages/GiftPage.jsx'),
  checkout: () => import('../pages/checkout/CheckoutPage.jsx'),
  success: () => import('../pages/SuccessPage.jsx'),
  account: () => import('../pages/AccountPage.jsx'),
  confirm: () => import('../pages/ConfirmPage.jsx'),
  ritual: () => import('../pages/RitualPage.jsx'),
  guide: () => import('../pages/GuidePage.jsx'),
  guideArticle: () => import('../pages/GuideArticle.jsx'),
  terms: () => import('../pages/TermsPage.jsx'),
  privacy: () => import('../pages/PrivacyPage.jsx'),
  contact: () => import('../pages/ContactPage.jsx'),
  awards: () => import('../pages/AwardsPage.jsx'),
  creators: () => import('../pages/CreatorsApplyPage.jsx'),
  emailPreview: () => import('../pages/EmailPreviewPage.jsx'),
  product: () => import('../pages/ProductPage.jsx'),
  products: () => import('../pages/ProductsPage.jsx'),
  ...(productBasketPreviewEnabled && {
    'buy/shop': () => import('../pages/BuyShopPage.jsx'),
    basket: () => import('../pages/ProductBasketPage.jsx'),
    'basket/checkout': () => import('../pages/ProductBasketCheckout.jsx'),
    'basket/receipt': () => import('../pages/ProductBasketReceipt.jsx'),
  }),
  notFound: () => import('../pages/NotFoundPage.jsx'),
};
export function initialRouteLoader(pathname, search = '') {
  pathname = pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/' || pathname === '/full') return routeLoaders.home;
  if (pathname === '/buy' && productBasketPreviewEnabled && isDirectBuyShop(new URLSearchParams(search))) return routeLoaders['buy/shop'];
  if (pathname === WIZARD_PATH) return routeLoaders.guided;
  if (pathname.startsWith('/guide/')) return routeLoaders.guideArticle;
  if (pathname.startsWith('/product/')) return routeLoaders.product;
  return routeLoaders[pathname.replace(/^\//, '').replace(/\/$/, '')] || routeLoaders.notFound;
}

export async function loadInitialRoute(pathname, search) {
  initialLoad = initialRouteLoader(pathname, search);
  initialPage = (await initialLoad()).default;
}

export function initialRouteComponent(load) {
  return load === initialLoad ? initialPage : undefined;
}
