import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./product-discovery-tests',outputDir:'/tmp/solum-product-discovery-tests',timeout:30000,
 use:{baseURL:'http://127.0.0.1:4199',screenshot:'only-on-failure'},
 webServer:[{command:'npm run dev -- --host 127.0.0.1 --port 4199 --strictPort',url:'http://127.0.0.1:4199',reuseExistingServer:false,env:{VITE_PRODUCT_BASKET_PREVIEW_DISABLED: 'true', VITE_SUPABASE_URL:'https://rodvvmfzkyjsqbufkjbc.supabase.co',VITE_SUPABASE_ANON_KEY:'mock-only',VITE_STRIPE_PUBLISHABLE_KEY:'pk_test_mock_only',VITE_META_PROMO_ENABLED:'false'}},{command:'node scripts/preview-public.mjs 4198',url:'http://127.0.0.1:4198',reuseExistingServer:false}],
 projects:[{name:'desktop',use:{viewport:{width:1440,height:1000}}},{name:'small-mobile',use:{viewport:{width:320,height:740},isMobile:true,hasTouch:true}},{name:'mobile',use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}],
});
