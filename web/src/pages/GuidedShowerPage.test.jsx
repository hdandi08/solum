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

it('leads with the GROUND starting price and explains what both kits do', () => {
  const html = renderToStaticMarkup(<MemoryRouter><GuidedShowerPage /></MemoryRouter>);
  const heroCopy = html.indexOf('class="guided-hero-copy"');
  const esquire = html.indexOf('alt="Esquire"');
  const start = html.indexOf('>Find my shower upgrade</button>', heroCopy);
  const price = html.indexOf('<strong>Kits from £65 with GROUND</strong>', heroCopy);
  const heading = html.indexOf('Get properly clean. Step out with confidence.', heroCopy);
  const kitPhoto = html.indexOf('alt="The SOLUM Back Scrub Cloth in use across the shoulders');
  const seal = html.indexOf('alt="RITUAL: Best Grooming Kit winner');
  const why = html.indexOf('Why it works', heroCopy);
  const expert = html.indexOf('SOLUM turns the shower into a consistent habit', kitPhoto);
  const publications = html.indexOf('aria-label="In the press"');
  expect(heroCopy).toBeGreaterThan(-1);
  expect(price).toBeGreaterThan(heroCopy);
  expect(price).toBeLessThan(heading);
  expect(heading).toBeLessThan(start);
  expect(html).toContain('Compare kits</button>');
  expect(html).toMatch(/<button[^>]*>Why SOLUM<\/button>/);
  expect(html).not.toMatch(/href="\/full#what"[^>]*>Why SOLUM<\/a>/);
  expect(html).toContain('03 Back Scrub Cloth · Included in both kits');
  expect(html.slice(heroCopy, start)).toContain('Get properly clean. Step out with confidence.');
  expect(why).toBeGreaterThan(kitPhoto);
  expect(expert).toBeGreaterThan(kitPhoto);
  expect(expert).toBeLessThan(why);
  expect(why).toBeLessThan(publications);
  expect(html.slice(why, publications)).toContain('A 10-minute daily routine with a step-by-step guide in the box.');
  expect(html.slice(heroCopy, start)).toContain('GROUND and RITUAL both');
  expect(html.slice(heroCopy, start)).toContain('Wash away sweat and grime');
  expect(html.slice(heroCopy, start)).toContain('after a workout, a sweaty commute or a long day');
  expect(html.slice(heroCopy, start)).toContain('scalp-to-toe clean');
  expect(html.slice(heroCopy, start)).toContain('RITUAL adds organic argan oil and a clay mixing bowl.');
  expect(html.slice(heroCopy, start)).toContain('Free UK delivery');
  const benefits = html.slice(why, publications);
  expect(benefits).toContain('<dt>Gentle cleanse</dt><dd>Our sulphate-free amino acid body wash lifts sweat and grime. Formulated at pH 4.5.');
  expect(benefits).toContain('<dt>A more thorough clean</dt><dd>The silicone massager helps loosen scalp buildup. A long cloth reaches your back, with a separate soft cloth for intimate areas.');
  expect(benefits).toContain('<dt>Softer skin</dt><dd>Fast-absorbing lotion helps hold in moisture. Both kits pair a Korean bathhouse-inspired exfoliating mitt with Moroccan clay for a deeper weekly reset. RITUAL adds argan oil.');
  expect(html).toContain('src="/products/kit/model-back.webp"');
  expect(html).toContain('/products/kit/model-back@600.webp 600w');
  expect(kitPhoto).toBeGreaterThan(start);
  expect(html.slice(start, kitPhoto)).toContain('Get a kit recommendation in about 30 seconds.');
  expect(seal).toBeGreaterThan(kitPhoto);
  expect(html.slice(seal, why)).toContain('<span>RITUAL</span>');
  expect(esquire).toBeGreaterThan(publications);
  expect(publications).toBeGreaterThan(kitPhoto);
  expect(publications).toBeLessThan(html.indexOf('id="products"'));
  expect(html).not.toContain('Pause press strip');
  for (const name of ['T3', 'Luxury Lifestyle Magazine', 'Carl Thompson', 'Men’s Fashion Magazine']) {
    expect(html.indexOf(`alt="${name}"`)).toBeGreaterThan(publications);
  }
});

it('keeps the guided menu inside the journey and labels the full-site exit explicitly', () => {
  const html = renderToStaticMarkup(<MemoryRouter><GuidedShowerPage /></MemoryRouter>);
  for (const label of ['Why SOLUM', 'Products', 'The Ritual', 'Awards &amp; Press', 'Contact']) {
    expect(html).toContain(`class="nav-link-action">${label}</button>`);
  }
  expect([...html.matchAll(/<a[^>]+href="\/full[^" ]*"[^>]*>([^<]*)<\/a>/g)].map((match) => match[1])).toEqual(['Full site']);
  const footer = html.match(/<footer[^>]*>.*?<\/footer>/s)?.[0];
  expect(footer).toMatch(/<button[^>]*>Contact<\/button>/);
  expect(footer).toContain('href="/terms#s6"');
  expect(footer).toContain('href="/privacy"');
  expect(footer).toContain('href="/full"');
});

it('highlights the time estimate with a decorative clock on the first step', () => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'intent' } } };
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}><GuidedShowerPage /></MemoryRouter>);
  const step = html.match(/<p class="guided-step">.*?<\/p>/s)?.[0];
  expect(step).toContain('Step 1 of 3');
  expect(step).toMatch(/<span class="guided-step-time"><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>About 30 seconds to find your kit<\/span>/);
});

it('uses the guided hero on the full storefront with a link to its kit cards', () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/full']}><FullSite /></MemoryRouter>);
  const hero = html.match(/<section id="home"[^>]*>.*?<\/section>/s)?.[0];
  expect(hero).toContain('Shower every day and still don’t feel properly clean?');
  expect(hero).toContain('An <strong>award-winning shower kit</strong>');
  expect(hero).toContain('src="/products/kit/still.webp"');
  expect(hero).toContain('<a class="guided-primary" href="#kits">Shop the kits</a>');
  expect(html).toContain('id="kits"');
});

it('shows the regular and discounted prices as soon as an offer is applied', () => {
  const active = { sharedOffer: { code: 'WELCOME10' }, promo: { code: 'WELCOME10', discount_percent: 10, valid: true } };
  const render = (page) => renderToStaticMarkup(<MemoryRouter><MetaPromoContext.Provider value={active}>{page}</MetaPromoContext.Provider></MemoryRouter>);
  const guided = render(<GuidedShowerPage />);
  const hero = guided.match(/<p class="guided-purchase-perks">.*?<\/p>/s)?.[0];
  expect(hero).toMatch(/Kits from.*<s>.*£65.*<\/s>.*£58\.50.*with GROUND/);
  const kits = render(<FullSite />).match(/<section class="kits-section".*?<\/section>/s)?.[0];
  expect(kits).toMatch(/<s>.*£85.*<\/s>.*£76\.50/);
  expect(kits).toMatch(/<s>.*£65.*<\/s>.*£58\.50/);
});

it('shows the RITUAL price on the recommendation with or without an offer', () => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'benefits' } } };
  const renderPrice = (offer) => renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}>
    <MetaPromoContext.Provider value={offer}><GuidedShowerPage /></MetaPromoContext.Provider>
  </MemoryRouter>).match(/<p class="guided-recommendation-price">(.*?)<\/p>/s)?.[1];

  expect(renderPrice(null)).toBe('RITUAL · £85');
  expect(renderPrice({ promo: { code: 'WELCOME20', discount_percent: 20, valid: true } })).toMatch(/RITUAL · .*<s>.*£85.*<\/s>.*£68\.00/);
});

it.each(['self', 'gift'])('places the Esquire award next to the RITUAL recommendation for %s shoppers', (intent) => {
  const draft = { intent, answers: { problems: [], outcomes: [] } };
  const entry = { pathname: '/', state: { showerGuide: { screen: 'benefits', draft } } };
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}><GuidedShowerPage /></MemoryRouter>);
  const purchase = html.slice(html.indexOf('class="guided-recommendation-next"'), html.indexOf('<details class="guided-routine"'));
  expect(purchase).toMatch(/RITUAL · £85.*The Best Grooming Kit.*Esquire Grooming Awards.*Buy RITUAL/s);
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


it('keeps the GROUND starting price on Explore kits in recommendations', () => {
  const entry = { pathname: '/', state: { showerGuide: { screen: 'benefits' } } };
  const render = (promo) => renderToStaticMarkup(<MemoryRouter initialEntries={[entry]}>
    <MetaPromoContext.Provider value={{ promo }}><GuidedShowerPage /></MetaPromoContext.Provider>
  </MemoryRouter>).match(/<button class="guided-secondary"[^>]*>Explore kits(.*?)<\/button>/s)?.[1];
  expect(render(null)).toContain('from £65');
  expect(render({ code: 'WELCOME10', discount_percent: 10, valid: true })).toMatch(/from .*£58\.50/);
  expect(render({ code: 'WELCOME20', discount_percent: 20, valid: true })).toMatch(/from .*£52\.00/);
});
