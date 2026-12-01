import { afterEach, describe, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ __loaded: true, init: vi.fn(), capture: vi.fn(), identify: vi.fn(), register: vi.fn(), startSessionRecording: vi.fn() }));
vi.mock('posthog-js', () => ({ default: sdk }));

function setup() {
  const store = new Map();
  vi.stubGlobal('sessionStorage', { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) });
  vi.stubGlobal('window', { location: { hostname: 'localhost', pathname: '/gift', search: '', href: 'http://localhost/gift' }, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { cookie: '', readyState: 'loading', referrer: '' });
  vi.stubEnv('VITE_POSTHOG_KEY', 'test-key');
  vi.useFakeTimers();
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); vi.clearAllMocks(); });

describe('PostHog gifting integration', () => {
  it('enriches the existing checkout events without overwriting their source or kit', async () => {
    setup();
    const { initAnalytics, capture, identify } = await import('./analytics.js');
    const ready = initAnalytics();
    capture('gift_page_viewed');
    window.location.pathname = '/buy';
    window.location.href = 'http://localhost/buy';
    identify('buyer@example.test');
    capture('checkout_initiated', { source: 'gift', kit: 'ritual', method: 'standard' });
    expect(sdk.capture).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1200);
    await ready;
    expect(sdk.capture).toHaveBeenCalledWith('$pageview', expect.objectContaining({ $current_url: 'http://localhost/gift' }));
    expect(sdk.capture).toHaveBeenCalledWith('gift_page_viewed', expect.objectContaining({ $current_url: 'http://localhost/gift' }));
    expect(sdk.identify).toHaveBeenCalledWith('buyer@example.test', {});
    expect(sdk.capture).toHaveBeenLastCalledWith('checkout_initiated', {
      source: 'gift', kit: 'ritual', method: 'standard', landing_experience: 'christmas_gifting', gift_occasion: 'christmas', $current_url: 'http://localhost/buy',
    });
  });
  it('tags automatic pageviews while preserving PostHog reserved properties', async () => {
    setup();
    const { initAnalytics } = await import('./analytics.js');
    const ready = initAnalytics();
    await vi.advanceTimersByTimeAsync(1200);
    await ready;
    expect(sdk.init.mock.calls[0][1].capture_performance).toEqual({ web_vitals: true });
    const hook = sdk.init.mock.calls[0][1].before_send;
    expect(hook(null)).toBeNull();
    expect(hook({ event: '$pageview', properties: { token: 'reserved', $current_url: 'http://localhost/gift' } })).toEqual({
      event: '$pageview', properties: { token: 'reserved', $current_url: 'http://localhost/gift', landing_experience: 'christmas_gifting', gift_occasion: 'christmas' },
    });
  });
});
