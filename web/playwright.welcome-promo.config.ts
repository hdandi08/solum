import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4192';
export default defineConfig({
  testDir: './welcome-promo-tests',
  outputDir: '/tmp/solum-welcome-promo-tests',
  use: { baseURL },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4192 --strictPort',
    url: baseURL,
    env: {
      VITE_PRODUCT_BASKET_PREVIEW_DISABLED: 'true',
      VITE_WELCOME_PROMO_ENABLED: 'true',
      VITE_META_PROMO_ENABLED: 'false',
      VITE_MULTI_KIT_CHECKOUT_ENABLED: 'true',
      VITE_SUPABASE_URL: 'https://rodvvmfzkyjsqbufkjbc.supabase.co',
      VITE_STRIPE_PUBLISHABLE_KEY: 'pk_test_mock_only',
      VITE_SUPABASE_ANON_KEY: 'mock-only',
    },
  },
});
