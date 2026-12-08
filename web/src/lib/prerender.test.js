import { describe, expect, it } from 'vitest';
import { assembleDocument, collectCss, pageSource } from '../../build/prerender.js';
import {renderSitemap} from '../../build/sitemap.js';

const template = '<html><head><!-- solum-seo:start --><title>Old</title><!-- solum-seo:end --></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
describe('public HTML generation', () => {
  it('puts real page content and correct head into the shell without removing the client app', () => {
    const html = assembleDocument(template, { head: '<title>Award winner</title>', body: '<h1>SOLUM RITUAL</h1><p>Costs $85</p>', styles: ['assets/main.css', 'assets/main.css'] });
    expect(html).toContain('<title>Award winner</title>');
    expect(html).not.toContain('<title>Old</title>');
    expect(html).toContain('<div id="root"><h1>SOLUM RITUAL</h1><p>Costs $85</p></div>');
    expect(html).toContain('<script src="/app.js">');
    expect(html.match(/rel="stylesheet"/g)).toHaveLength(1);
  });
  it('fails rather than silently publishing blank pages when a template changes', () => {
    expect(() => assembleDocument('<html></html>', { head: '' })).toThrow('SEO template markers');
    expect(() => assembleDocument(template.replace('<div id="root"></div>', ''), { head: '' })).toThrow('empty app root');
  });
  it('can suppress prerendered homepage content when a host serves it on checkout', () => {
    const checkoutHeader = '<nav class="co-checkout-nav">Secure Checkout</nav>';
    const html = assembleDocument(template, { head: '<title>SOLUM</title>', body: '<h1>The shower guide</h1>', pathname: '/', checkoutHeader });
    expect(html).toContain(checkoutHeader);
    expect(html).not.toContain('Opening checkout');
    const guard = html.match(/<script id="solum-prerender-route">(.*?)<\/script>/s)[1];
    for (const [pathname, hidden] of [['/', false], ['/buy', true], ['/buy/', true], ['/account', true]]) {
      const dataset = {};
      new Function('location', 'document', guard)({ pathname }, { documentElement: { dataset } });
      expect(Object.hasOwn(dataset, 'hidePrerender')).toBe(hidden);
      expect(Object.hasOwn(dataset, 'openingCheckout')).toBe(pathname.startsWith('/buy'));
    }
  });
  it('only shows the dev guide snapshot on its matching host and entry', () => {
    const html = assembleDocument(template, { head: '<title>SOLUM</title>', body: '<h1>The shower guide</h1>', pathname: '/', guidedHome: true, productionGuide: false });
    const guard = html.match(/<script id="solum-prerender-route">(.*?)<\/script>/s)[1];
    for (const [hostname, hash, hidden] of [
      ['dev.d3pa095gzazg3c.amplifyapp.com', '', false],
      ['dev.d3pa095gzazg3c.amplifyapp.com', '#kits', true],
      ['bysolum.co.uk', '', true],
    ]) {
      const dataset = {};
      new Function('location', 'document', guard)({ pathname: '/', hostname, hash }, { documentElement: { dataset } });
      expect(Object.hasOwn(dataset, 'hidePrerender')).toBe(hidden);
    }
  });
  it('includes route and shared CSS without downloading unrelated route CSS', () => {
    const manifest = {
      'src/main.jsx': { isEntry: true, css: ['main.css'] },
      'src/pages/FullSite.jsx': { css: ['home.css'], imports: ['shared'] },
      shared: { css: ['shared.css'] },
      'src/pages/BuyPage.jsx': { css: ['checkout.css'] },
    };
    expect(collectCss(manifest, 'src/pages/FullSite.jsx')).toEqual(['main.css', 'home.css', 'shared.css']);
    expect(() => collectCss(manifest, 'missing')).toThrow('Missing built page');
  });
  it('uses the real component for detail routes and rejects unknown public routes', () => {
    expect(pageSource('/products')).toBe('src/pages/ProductsPage.jsx');
    expect(pageSource('/', { guidedHome: true })).toBe('src/pages/GuidedShowerPage.jsx');
    expect(pageSource('/')).toBe('src/pages/FullSite.jsx');
    expect(pageSource('/full', { guidedHome: true })).toBe('src/pages/FullSite.jsx');
    expect(pageSource('/product/08-cleansing-cloth')).toBe('src/pages/ProductPage.jsx');
    expect(pageSource('/guide/mens-shower-routine')).toBe('src/pages/GuideArticle.jsx');
    expect(() => pageSource('/account')).toThrow('No public renderer');
  });
  it('publishes product pages and their real original photographs in the XML sitemap',()=>{
    const xml=renderSitemap();
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain('<loc>https://bysolum.co.uk/products</loc>');
    expect(xml).toContain('<image:loc>https://bysolum.co.uk/products/02/detail.webp</image:loc>');
    expect(xml).not.toContain('data:image');
  });
});
