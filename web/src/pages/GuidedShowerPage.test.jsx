import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import GuidedShowerPage from './GuidedShowerPage.jsx';
import FullSite from './FullSite.jsx';
import { MetaPromoContext } from '../components/metaPromo/metaPromoContext.js';

it('makes four original product previews and the full library crawlable on the guided landing',()=>{
 const html=renderToStaticMarkup(<MemoryRouter><GuidedShowerPage/></MemoryRouter>);
 expect(html.match(/class="product-card"/g)).toHaveLength(4);
 expect(html).toContain('href="/products"');
 expect(html).toContain('src="/products/03/use-2.webp"');
 expect(html).toContain('href="/product/04-scalp-massager"');
});

vi.mock('../lib/analytics.js', () => ({ capture: () => {} }));
await vi.hoisted(async () => { globalThis.React = (await import('react')).default; });

it('leads with the starting price and features RITUAL with press above the kit photo', () => {
  const html = renderToStaticMarkup(<MemoryRouter><GuidedShowerPage /></MemoryRouter>);
  const heroCopy = html.indexOf('class="guided-hero-copy"');
  const esquire = html.indexOf('alt="Esquire"');
  const start = html.indexOf('>Shop kits</button>', heroCopy);
  const price = html.indexOf('<strong>Kits from £65</strong>', heroCopy);
  const heading = html.indexOf('A deeper clean that lasts.', heroCopy);
  const kitPhoto = html.indexOf('alt="Inside the SOLUM RITUAL box with all included products and tools');
  const award = html.indexOf('class="guided-hero-award"', heroCopy);
  const preview = html.indexOf('A preview of your ritual', heroCopy);
  const expert = html.indexOf('SOLUM turns the shower into a consistent habit', kitPhoto);
  const publications = html.indexOf('aria-label="In the press"');
  const products = html.indexOf('>Explore all 9 products', publications);
  expect(heroCopy).toBeGreaterThan(-1);
  expect(price).toBeGreaterThan(heroCopy);
  expect(price).toBeLessThan(heading);
  expect(html.slice(price, heading)).toContain('Free UK delivery');
  expect(price).toBeLessThan(start);
  expect(heading).toBeLessThan(start);
  expect(html).not.toContain('Who are you shopping for?');
  expect(html).toMatch(/<button[^>]*>Why SOLUM<\/button>/);
  expect(html).not.toMatch(/href="\/full#what"[^>]*>Why SOLUM<\/a>/);
  expect(html).toContain('<figcaption>Inside RITUAL · £85</figcaption>');
  const heroImage = html.slice(kitPhoto, html.indexOf('<figcaption>Inside RITUAL'));
  expect(heroImage).not.toContain('src="/awards/esquire-grooming-awards-2026-winner.webp"');
  expect(html.slice(heroCopy, start)).toContain('A deeper clean that lasts.<br/>Confidence that shows.');
  expect(preview).toBeGreaterThan(start);
  expect(preview).toBeLessThan(publications);
  expect(publications).toBeLessThan(kitPhoto);
  expect(products).toBeGreaterThan(publications);
  expect(expert).toBeGreaterThan(products);
  expect(html.slice(preview, publications)).toContain('A 10-minute daily clean and a 22-minute weekly spa-style reset at home.');
  expect(html.slice(heading, start)).toContain('The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.');
  expect(html.slice(heroCopy, start)).toContain('Cedarwood + Vetiver');
  expect(html.slice(heroCopy, kitPhoto)).not.toContain('Watch the routine');
  expect(html.slice(heroCopy, start)).toContain('Signature scent:');
  expect(html.slice(heroCopy, kitPhoto)).not.toContain('RITUAL adds');
  expect(html.slice(heroCopy, start)).toContain('Free UK delivery');
  const film = html.slice(preview, publications);
  expect(film).toContain('See the routine');
  expect(film).toContain('src="/awards/esquire-grooming-awards-2026-winner.webp"');
  expect(film).toContain('<video');
  expect(film).toContain('preload="none"');
  expect(film).not.toMatch(/<video[^>]* src=/);
  expect(film).toContain('Read the product benefits');
  expect(film).toContain('Daily clean · 10 min');
  expect(film).toContain('Weekly spa-style reset · 22 min');
  expect(film).toContain('Amino acid formula at pH 4.5. Clean skin without the tight feel.');
  expect(film).toContain('Cold-pressed organic argan. Soft, comfortable skin after rinsing.');
  expect(html).toContain('src="/products/kit/still.webp"');
  expect(html).toContain('/products/kit/still@600.webp 600w');
  expect(kitPhoto).toBeGreaterThan(start);
  expect(award).toBeGreaterThan(heading);
  expect(award).toBeLessThan(start);
  expect(html.slice(award, start)).toContain('Winner');
  expect(html.slice(award, start)).toContain('2026');
  expect(html.slice(award, start)).toContain('Best Grooming Kit');
  expect(html.slice(award, start)).toContain('Esquire Grooming Awards');
  expect(esquire).toBeGreaterThan(publications);
  expect(publications).toBeLessThan(html.indexOf('id="products"'));
  expect(html).not.toContain('Pause press strip');
  for (const name of ['T3', 'Luxury Lifestyle Magazine', 'Men’s Fashion Magazine']) {
    expect(html.indexOf(`alt="${name}"`)).toBeGreaterThan(publications);
  }
});

it('keeps the guided menu inside the journey and labels the full-site exit explicitly', () => {
  const html = renderToStaticMarkup(<MemoryRouter><GuidedShowerPage /></MemoryRouter>);
  for (const label of ['Why SOLUM', 'Products', 'Shower routine', 'Awards &amp; Press', 'Contact']) {
    expect(html).toContain(`class="nav-link-action">${label}</button>`);
  }
  expect([...html.matchAll(/<a[^>]+href="\/full[^" ]*"[^>]*>([^<]*)<\/a>/g)].map((match) => match[1])).toEqual(['Get refill updates', 'Full site']);
  const footer = html.match(/<footer[^>]*>.*?<\/footer>/s)?.[0];
  expect(footer).toMatch(/<button[^>]*>Contact<\/button>/);
  expect(footer).toContain('href="/terms#s6"');
  expect(footer).toContain('href="/privacy"');
  expect(footer).toContain('href="/full"');
  expect(footer).toContain('Bysolum Ltd · Company No. 17117056');
  expect(footer).toMatch(/href="https:\/\/instagram\.com\/bysolum\.body"[^>]*><svg/);
  expect(footer).toMatch(/href="https:\/\/www\.tiktok\.com\/@bysolum"[^>]*><svg/);
});

it.each(['intent', 'problems', 'outcomes', 'benefits', 'age'])('opens older %s history on the kit choices', (screen) => {
  const entry = { pathname: '/', state: { showerGuide: { screen } } };
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}><GuidedShowerPage /></MemoryRouter>);
  expect(html).toContain('Choose your shower kit.');
  expect(html).toContain('Buy RITUAL</a>');
  expect(html).toContain('Buy GROUND</a>');
  expect(html).not.toContain('Who are you shopping for?');
});

it('uses the guided hero on the full storefront with a link to its kit cards', () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/full']}><FullSite /></MemoryRouter>);
  const hero = html.match(/<section id="home"[^>]*>.*?<\/section>/s)?.[0];
  expect(hero).toContain('Clean that lasts. Confidence that shows.');
  expect(hero).toContain('The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.');
  expect(hero).not.toContain('Watch the routine');
  expect(hero).toContain('src="/products/kit/still.webp"');
  expect(hero).toContain('<a class="guided-primary" href="#kits">Shop the kits</a>');
  expect(html).toContain('id="kits"');
  const footer = html.match(/<footer[^>]*>.*?<\/footer>/s)?.[0];
  expect(footer).toContain('Bysolum Ltd · Company No. 17117056');
  expect(footer).toMatch(/href="https:\/\/instagram\.com\/bysolum\.body"[^>]*><svg/);
  expect(footer).toMatch(/href="https:\/\/www\.tiktok\.com\/@bysolum"[^>]*><svg/);
});

it('shows the regular and discounted prices as soon as an offer is applied', () => {
  const active = { sharedOffer: { code: 'WELCOME10' }, promo: { code: 'WELCOME10', discount_percent: 10, valid: true } };
  const render = (page) => renderToStaticMarkup(<MemoryRouter><MetaPromoContext.Provider value={active}>{page}</MetaPromoContext.Provider></MemoryRouter>);
  const guided = render(<GuidedShowerPage />);
  const hero = guided.match(/<p class="guided-purchase-perks">.*?<\/p>/s)?.[0];
  expect(hero).toMatch(/Kits from.*<s>.*£65.*<\/s>.*£58\.50.*Free UK delivery/);
  const kits = render(<FullSite />).match(/<section class="kits-section".*?<\/section>/s)?.[0];
  expect(kits).toMatch(/<s>.*£85.*<\/s>.*£76\.50/);
  expect(kits).toMatch(/<s>.*£65.*<\/s>.*£58\.50/);
});

it('shows both regular and discounted prices beside the kit choices', () => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'kits' } } };
  const render = (promo) => renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}>
    <MetaPromoContext.Provider value={{ promo }}><GuidedShowerPage /></MetaPromoContext.Provider>
  </MemoryRouter>);
  expect(render(null)).toMatch(/RITUAL · £85.*Buy RITUAL.*GROUND · £65.*Buy GROUND/s);
  const discounted = render({ code: 'WELCOME10', discount_percent: 10, valid: true });
  expect(discounted).toMatch(/RITUAL · .*£76\.50.*Buy RITUAL.*GROUND · .*£58\.50.*Buy GROUND/s);
});

it.each(['self', 'gift'])('places the Esquire award next to the RITUAL choice for %s shoppers', (intent) => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'kits', draft: { intent } } } };
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}><GuidedShowerPage /></MemoryRouter>);
  const ritual = html.match(/<article class="guided-recommendation">.*?<\/article>/s)?.[0];
  expect(ritual).toMatch(/We recommend RITUAL.*RITUAL · £85.*The Best Grooming Kit.*Esquire Grooming Awards.*Buy RITUAL/s);
  expect(html.match(/alt="RITUAL: Best Grooming Kit winner/g)).toHaveLength(1);
});

it.each(['ritual', 'ground'])('attributes the Esquire award accurately on the %s kit details', (kitId) => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'kit', kitId } } };
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}><GuidedShowerPage /></MemoryRouter>);
  const intro = html.slice(html.indexOf('class="guided-kit-intro"'), html.indexOf('<div class="guided-split">'));
  expect(intro).toContain(`Buy ${kitId.toUpperCase()}`);
  expect(intro.includes('The Best Grooming Kit')).toBe(kitId === 'ritual');
});

it('only advertises a welcome offer the shopper can claim at checkout', () => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'benefits' } } };
  const render = (welcomeAvailable) => renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}>
    <MetaPromoContext.Provider value={{ welcomeAvailable }}><GuidedShowerPage /></MetaPromoContext.Provider>
  </MemoryRouter>);

  expect(render(false)).not.toContain('Your SOLUM welcome.');
  expect(render(true)).toContain('Get 10% off your order before checkout.');
});
