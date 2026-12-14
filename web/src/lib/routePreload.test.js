import { describe, expect, it } from 'vitest';
import { routePreload } from '../../build/routePreload.js';

const chunk = (fileName, source, imports = [], extra = {}) => ({
  type: 'chunk', fileName, facadeModuleId: `/project/src/${source}`, imports, ...extra,
});

it('preloads only the landing route and its shared dependencies, including styles', () => {
  const bundle = {
    'home.js': chunk('home.js', 'pages/FullSite.jsx', ['shared.js']),
    'guided.js': chunk('guided.js', 'pages/GuidedShowerPage.jsx', ['shared.js'], { viteMetadata: { importedCss: new Set(['guided.css']) } }),
    'welcome.js': chunk('welcome.js', 'pages/WelcomePage.jsx', ['shared.js'], { viteMetadata: { importedCss: new Set(['guided.css']) } }),
    'buy.js': chunk('buy.js', 'pages/BuyPage.jsx', ['shared.js', 'stripe.js'], { viteMetadata: { importedCss: new Set(['buy.css']) } }),
    'stripe.js': chunk('stripe.js', 'lib/stripe.js'),
    'shared.js': chunk('shared.js', 'shared.js', ['shared.js']),
    'account.js': chunk('account.js', 'pages/AccountPage.jsx'),
  };
  const [tag] = routePreload().transformIndexHtml.handler('', { bundle });
  expect(tag.injectTo).toBe('head');
  const routes = JSON.parse(tag.children.match(/const routes=(.*?);const route=/)[1]);
  expect(routes['/'].map(a => a.href)).toEqual(['/home.js', '/shared.js']);
  expect(routes['/full']).toEqual(routes['/']);
  expect(routes['/buy'].map(a => a.href)).toEqual(['/buy.js', '/buy.css', '/shared.js', '/stripe.js']);
  expect(routes['/welcome'].map(a => a.href)).toEqual(['/welcome.js', '/guided.css', '/shared.js']);
  expect(routes['/wizard'].map(a => a.href)).toEqual(['/guided.js', '/guided.css', '/shared.js']);
  expect(Object.values(routes).flat().some(a => a.href === '/account.js')).toBe(false);
  expect(tag.children).toContain("link.crossOrigin='';document.head.appendChild(link)");
  expect(tag.children).toContain("if(route==='/buy')import(\"/stripe.js\")");

  const preload = ({ hostname, pathname = '/', hash = '' }) => {
    const [script] = routePreload().transformIndexHtml.handler('', { bundle });
    const links = [];
    const document = { createElement: () => ({}), head: { appendChild: link => links.push(link.href) } };
    new Function('location', 'document', script.children)({ hostname, pathname, hash }, document);
    return links;
  };
  expect(preload({ hostname: 'bysolum.co.uk' })).toEqual(['/home.js', '/shared.js']);
  expect(preload({ hostname: 'dev.d3pa095gzazg3c.amplifyapp.com', hash: '#kits' })).toEqual(['/home.js', '/shared.js']);
  expect(preload({ pathname: '/full' })).toEqual(['/home.js', '/shared.js']);
  expect(preload({ pathname: '/wizard/' })).toEqual(['/guided.js', '/guided.css', '/shared.js']);
});

describe('landing build safety', () => {
  it('fails the build when landing chunks cannot be located', () => {
    expect(() => routePreload().transformIndexHtml.handler('', { bundle: {} })).toThrow('Missing landing page preload chunks');
  });
});

// Every statically rendered landing must preserve its content while the correct
// interactive component downloads, including canonical trailing-slash aliases.
import { PUBLIC_PATHS } from '../seo/metadata.js';
import { initialRouteLoader, routeLoaders } from './routeLoaders.js';
it('preloads the right interactive component for every public HTML landing', () => {
  for (const path of [...PUBLIC_PATHS, '/full', '/welcome']) {
    expect(initialRouteLoader(path)).not.toBe(routeLoaders.notFound);
    expect(initialRouteLoader(path + '/')).toBe(initialRouteLoader(path));
  }
  expect(initialRouteLoader('/')).toBe(routeLoaders.home);
  expect(initialRouteLoader('/wizard/')).toBe(routeLoaders.guided);
});
