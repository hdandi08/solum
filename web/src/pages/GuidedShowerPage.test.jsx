import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import GuidedShowerPage from './GuidedShowerPage.jsx';

vi.mock('../lib/analytics.js', () => ({ capture: () => {} }));
await vi.hoisted(async () => { globalThis.React = (await import('react')).default; });

it('leads with the award-winning kit and shows the open-box photo before the three steps', () => {
  const html = renderToStaticMarkup(<MemoryRouter><GuidedShowerPage /></MemoryRouter>);
  const heroCopy = html.indexOf('class="guided-hero-copy"');
  const esquire = html.indexOf('alt="Esquire"');
  const start = html.indexOf('Find the right kit');
  const price = html.indexOf('Kits from £65', heroCopy);
  const kitPhoto = html.indexOf('alt="Inside the SOLUM RITUAL box');
  const seal = html.indexOf('alt="RITUAL: Best Grooming Kit winner');
  const why = html.indexOf('Why it works', heroCopy);
  const publications = html.indexOf('aria-label="In the press"');
  expect(heroCopy).toBeGreaterThan(-1);
  expect(price).toBeGreaterThan(heroCopy);
  expect(price).toBeLessThan(start);
  expect(html).toContain('Compare kits</button>');
  expect(html).toContain('Inside RITUAL · £85');
  expect(html.slice(heroCopy, start)).toContain('Shower every day and still don’t feel properly clean?');
  expect(why).toBeGreaterThan(kitPhoto);
  expect(why).toBeLessThan(publications);
  expect(html.slice(why, publications)).toContain('A daily shower and weekly reset, designed for men.');
  expect(html.slice(heroCopy, start)).toContain('An <strong>award-winning shower kit</strong>');
  expect(html.slice(heroCopy, start)).toContain('makes a scalp-to-toe clean an easy daily habit.');
  expect(html.slice(heroCopy, start).match(/class="guided-detail-icon"/g)).toHaveLength(2);
  for (const step of ['Cleanse', 'All-over care', 'Restore']) expect(html.slice(why, publications)).toContain(`>${step}<`);
  expect(html.slice(why, publications)).toContain('Long cloth for body and back. Textured mitt for deeper exfoliation. Soft cloth for intimate areas.');
  expect(html.slice(why, publications)).toContain('<dt>Restore</dt><dd>Fast-absorbing lotion after your shower.');
  expect(html.slice(heroCopy, start)).not.toContain('A 10-minute routine with sulphate-free body wash');
  const scent = html.indexOf('Signature scent: <strong>Cedarwood + Vetiver</strong>', heroCopy);
  expect(scent).toBeGreaterThan(heroCopy);
  expect(scent).toBeLessThan(start);
  expect(html.slice(heroCopy, start)).not.toContain('alt="Esquire"');
  expect(html).toContain('src="/products/kit/still.webp"');
  expect(kitPhoto).toBeGreaterThan(start);
  expect(seal).toBeGreaterThan(kitPhoto);
  expect(esquire).toBeGreaterThan(publications);
  expect(publications).toBeGreaterThan(kitPhoto);
  for (const name of ['T3', 'Luxury Lifestyle Magazine', 'Carl Thompson', 'Men’s Fashion Magazine']) {
    expect(html.indexOf(`alt="${name}"`)).toBeGreaterThan(publications);
  }
});
