import { describe, expect, it } from 'vitest';
import { guidedDestination, isWizardPath, legacyStorefrontHref, storefrontSectionHref } from './guidedLanding.js';

describe('storefront and wizard paths', () => {
  it('keeps the wizard on its own route and links storefront sections from the root', () => {
    expect(isWizardPath('/wizard')).toBe(true);
    expect(isWizardPath('/wizard/')).toBe(true);
    expect(isWizardPath('/')).toBe(false);
    expect(isWizardPath('/full')).toBe(false);
    expect(storefrontSectionHref('#kits')).toBe('/#kits');
  });

  it('redirects old full-site links without losing the offer, attribution or section', () => {
    expect(legacyStorefrontHref({ pathname: '/full/', search: '?offer=WELCOME10&utm_source=meta', hash: '#kits' })).toBe('/?offer=WELCOME10&utm_source=meta#kits');
    expect(legacyStorefrontHref({ pathname: '/full' })).toBe('/');
    expect(legacyStorefrontHref({ pathname: '/', hash: '#kits' })).toBeNull();
    expect(legacyStorefrontHref({ pathname: '/wizard' })).toBeNull();
  });

  it('preserves campaign attribution without inheriting order state or email', () => {
    const search = '?utm_source=meta&fbclid=example&source=aw&kit=ground&items=ground&email=test@example.com';
    expect(guidedDestination('/full', search, { hash: '#what' })).toBe('/full?utm_source=meta&fbclid=example&source=aw#what');
    expect(guidedDestination('/buy', search, { kit: 'ritual' })).toBe('/buy?utm_source=meta&fbclid=example&source=aw&kit=ritual');
    expect(guidedDestination('/buy', '?offer=welcome10&code=auth&email=private', { kit: 'ritual' })).toBe('/buy?offer=WELCOME10&kit=ritual');
  });
});
