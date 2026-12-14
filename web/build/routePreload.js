import { WIZARD_PATH } from '../src/lib/storefrontPath.js';

// Static hosting serves the same HTML for every route. Preload only the current
// landing page's chunk graph while the main app is downloading.
export function routePreload() {
  return {
    name: 'solum-route-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const chunks = Object.values(bundle).filter(item => item.type === 'chunk');
        const find = suffix => chunks.find(chunk => chunk.facadeModuleId?.endsWith(suffix))
          ?? chunks.find(chunk => chunk.moduleIds?.some(id => id.endsWith(suffix)));
        const collect = entry => {
          const seen = new Set();
          const assets = [];
          const visit = chunk => {
            if (!chunk || seen.has(chunk.fileName)) return;
            seen.add(chunk.fileName);
            if (!chunk.isEntry) assets.push({ href: `/${chunk.fileName}`, rel: 'modulepreload' });
            for (const css of chunk.viteMetadata?.importedCss ?? []) {
              assets.push({ href: `/${css}`, rel: 'preload', as: 'style' });
            }
            for (const file of chunk.imports) visit(bundle[file]);
          };
          visit(entry);
          return assets;
        };
        const home = find('/src/pages/FullSite.jsx');
        const guided = find('/src/pages/GuidedShowerPage.jsx');
        const welcome = find('/src/pages/WelcomePage.jsx');
        const buy = find('/src/pages/BuyPage.jsx');
        const stripe = find('/src/lib/stripe.js');
        const routesRequired = { FullSite: home, GuidedShowerPage: guided, WelcomePage: welcome, BuyPage: buy, stripe };
        const missing = Object.keys(routesRequired).filter(name => !routesRequired[name]);
        if (missing.length) throw new Error(`Missing landing page preload chunks: ${missing.join(', ')}`);
        const routes = { '/': collect(home), '/full': collect(home), [WIZARD_PATH]: collect(guided), '/welcome': collect(welcome), '/buy': collect(buy) };
        return [{
          tag: 'script',
          attrs: { id: 'solum-route-preload' },
          injectTo: 'head',
          children: `(()=>{const routes=${JSON.stringify(routes)};const route=location.pathname.replace(/\\/+$/,'')||'/';for(const asset of routes[route]||[]){const link=document.createElement('link');Object.assign(link,asset);link.crossOrigin='';document.head.appendChild(link);}if(route==='/buy')import(${JSON.stringify('/' + stripe.fileName)}).catch(()=>{});})();`,
        }];
      },
    },
  };
}
