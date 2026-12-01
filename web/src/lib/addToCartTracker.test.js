import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buyClick } from './addToCartTracker.js';
import { capture, fbAddToCart, ttqAddToCart } from './analytics';

vi.mock('./analytics', () => ({ capture: vi.fn(), fbAddToCart: vi.fn(), ttqAddToCart: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('on-site checkout navigation', () => {
  it('marks an explicit kit click without changing its URL or attribution', () => {
    const event = { button: 0, preventDefault: vi.fn() };
    const navigate = vi.fn();
    const href = '/buy?source=gift&experience=christmas_gifting&kit=ground';
    buyClick(event, navigate, href, 'ground');
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(href, { state: { checkoutEntry: 'site' } });
    expect(capture).toHaveBeenCalledWith('add_to_cart', expect.objectContaining({ kit_id: 'ground' }));
    expect(fbAddToCart).toHaveBeenCalledOnce();
    expect(ttqAddToCart).toHaveBeenCalledOnce();
  });

  it('carries a guided kit choice to checkout without putting its visit ID in the URL', () => {
    const event = { button: 0, preventDefault: vi.fn() };
    const navigate = vi.fn();
    const href = '/buy?utm_source=meta&kit=ritual';
    const attribution = { guide_visit_id: 'visit-1', guide_tracking_version: 1, environment: 'dev' };
    const state = { checkoutEntry: 'site', guidedCheckout: { kit: 'ritual', attribution } };

    buyClick(event, navigate, href, 'ritual', state);

    expect(navigate).toHaveBeenCalledWith(href, { state });
    expect(capture).toHaveBeenCalledWith('add_to_cart', expect.objectContaining({ ...attribution, kit_id: 'ritual' }));
    expect(fbAddToCart).toHaveBeenCalledOnce();
    expect(fbAddToCart).toHaveBeenCalledWith('ritual', 'RITUAL', 85);
    expect(ttqAddToCart).toHaveBeenCalledOnce();
    expect(ttqAddToCart).toHaveBeenCalledWith('ritual', 'RITUAL', 85);
  });

  it('navigates straight to a fresh checkout document if the Awin tag is present', () => {
    const assign = vi.fn();
    const setItem = vi.fn();
    const navigate = vi.fn();
    const href = '/buy?offer=WELCOME20&kit=ritual';
    const state = { checkoutEntry: 'site', guidedCheckout: { kit: 'ritual', attribution: { guide_visit_id: 'visit-1' } } };
    vi.stubGlobal('window', {
      document: { getElementById: () => ({}) },
      location: { assign },
      sessionStorage: { setItem },
    });
    try {
      buyClick({ button: 0, preventDefault: vi.fn() }, navigate, href, 'ritual', state);
      expect(navigate).not.toHaveBeenCalled();
      expect(assign).toHaveBeenCalledOnce();
      expect(assign).toHaveBeenCalledWith(href);
      expect(JSON.parse(setItem.mock.calls[0][1])).toMatchObject({ href, state });
    } finally { vi.unstubAllGlobals(); }
  });

  it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }])('preserves native new-tab behaviour for %j', modifier => {
    const event = { button: 0, preventDefault: vi.fn(), ...modifier };
    const navigate = vi.fn();
    buyClick(event, navigate, '/buy?kit=ritual', 'ritual');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
