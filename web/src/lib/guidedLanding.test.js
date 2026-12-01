import { describe, expect, it } from 'vitest';
import { guidedLandingEnabled, guidedDestination, storefrontSectionHref } from './guidedLanding.js';

describe('the dev shower guide', () => {
  const dev = 'dev.d3pa095gzazg3c.amplifyapp.com';
  it('uses separate paths for the guide and full-site sections in dev', () => {
    expect(guidedLandingEnabled({ hostname: dev, pathname: '/' })).toBe(true);
    expect(guidedLandingEnabled({ hostname: dev, pathname: '/full' })).toBe(false);
    expect(guidedLandingEnabled({ hostname: dev, pathname: '/', hash: '#kits' })).toBe(true);
    expect(storefrontSectionHref('#kits', dev)).toBe('/full#kits');
    expect(storefrontSectionHref('#kits', 'www.bysolum.co.uk')).toBe('/#kits');
  });

  it('enables the production guide and full-site links only with the launch flag', () => {
    expect(guidedLandingEnabled({ hostname: 'bysolum.co.uk', pathname: '/' }, false, true)).toBe(true);
    expect(guidedLandingEnabled({ hostname: 'www.bysolum.co.uk', pathname: '/full' }, false, true)).toBe(false);
    expect(guidedLandingEnabled({ hostname: 'preview.example.com', pathname: '/' }, false, true)).toBe(false);
    expect(storefrontSectionHref('#kits', 'www.bysolum.co.uk', true)).toBe('/full#kits');
  });

  it('allows local development and keeps production on the full homepage', () => {
    expect(guidedLandingEnabled({ hostname: '127.0.0.1', pathname: '/' }, true)).toBe(true);
    expect(guidedLandingEnabled({ hostname: '127.0.0.1', pathname: '/' }, false)).toBe(false);
    expect(guidedLandingEnabled({ hostname: 'www.bysolum.co.uk', pathname: '/' }, true)).toBe(false);
  });

  it('preserves campaign attribution without inheriting order state or email', () => {
    const search = '?utm_source=meta&fbclid=example&source=aw&kit=ground&items=ground&email=test@example.com';
    expect(guidedDestination('/full', search, { hash: '#what' })).toBe('/full?utm_source=meta&fbclid=example&source=aw#what');
    expect(guidedDestination('/buy', search, { kit: 'ritual' })).toBe('/buy?utm_source=meta&fbclid=example&source=aw&kit=ritual');
    expect(guidedDestination('/buy', '?offer=welcome10&code=auth&email=private', { kit: 'ritual' })).toBe('/buy?offer=WELCOME10&kit=ritual');
  });
});
