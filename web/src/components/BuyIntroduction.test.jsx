import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import BuyIntroduction from './BuyIntroduction.jsx';

globalThis.React = React;
const render = (entry, kitId = 'ritual') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[entry]}><BuyIntroduction kitId={kitId} /></MemoryRouter>
);

describe('buy entry experience', () => {
  it.each([
    ['/buy', 'ritual'],
    ['/buy?kit=ritual&utm_source=meta', 'ritual'],
    ['/buy?kit=ground&utm_source=meta', 'ground'],
  ])('shows the guided shower introduction for direct %s arrivals', (entry, kitId) => {
    const html = render(entry, kitId);
    expect(html).toContain('Clean that lasts. Confidence that shows.');
    expect(html).toContain('The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.');
    expect(html.indexOf('Clean that lasts. Confidence that shows.')).toBeLessThan(html.indexOf('checkout-proof-condensed'));
    expect(html).toContain('Signature scent · Cedarwood + Vetiver');
    expect(html).toContain('checkout-proof-condensed');
    expect(html).toContain('src="/press/esquire-logo.svg" alt="Esquire"');
    expect(html).toContain('<strong>Best Grooming Kit</strong>');
    expect(html).toContain('Grooming Awards 2026');
    expect(html).not.toContain('RITUAL · Best Grooming Kit');
  });

  it.each(['ritual', 'ground'])('skips the sales introduction after choosing %s on site', kitId => {
    const html = render({ pathname: '/buy', search: `?kit=${kitId}`, state: { checkoutEntry: 'site' } }, kitId);
    expect(html).toContain('>Checkout</h1>');
    expect(html).not.toContain('Clean that lasts. Confidence that shows.');
    expect(html).not.toContain('The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.');
    expect(html).not.toContain('Signature scent · Cedarwood + Vetiver');
    expect(html).toContain('checkout-proof-condensed');
    expect(html).toContain('RITUAL · Best Grooming Kit');
    expect(html).not.toContain('checkout-proof-esquire');
    for (const name of ['T3', 'Luxury Lifestyle Magazine', 'Carl Thompson', 'Men’s Fashion Magazine']) {
      expect(html).toContain(`alt="${name}"`);
    }
  });

  it('does not mistake unrelated navigation state for a kit decision', () => {
    const html = render({ pathname: '/buy', state: { previousPage: '/contact' } }, 'ground');
    expect(html).toContain('Clean that lasts. Confidence that shows.');
    expect(html).toContain('The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.');
  });
});
