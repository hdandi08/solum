import { storefrontSectionHref } from '../../lib/guidedLanding.js';
import {localiseReservation,withReservationAttempt,clearReservationAttempt,releaseReservation} from '../../lib/reservation.js';
import { useState, useEffect, useRef, Fragment } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import { KITS } from '../../data/kits.js';
import { getDispatchDate, estDeliveryDate } from '../../lib/dispatch.js';
import tshirtImg from '../../assets/solum-tshirt.jpeg';
import MobileHeader from './MobileHeader.jsx';
import OrderSummary from './OrderSummary.jsx';
import StepDetails from './StepDetails.jsx';
import StepDelivery from './StepDelivery.jsx';
import StepPayment from './StepPayment.jsx';
import SolumWordmark from '../../components/SolumWordmark.jsx';
import './checkout.css';
import { jumpTop } from '../../lib/scroll.js';
import { readCheckoutInventory, saveStockWaitlist } from '../../lib/checkoutStock.js';
import AlternativeKitOffer from '../../components/AlternativeKitOffer.jsx';
import { captureStockEvent } from '../../lib/stockAnalytics.js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const ANON_KEY     = import.meta.env.VITE_SUPABASE_ANON_KEY;
const STRIPE_KEY   = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;

const stripePromise = loadStripe(STRIPE_KEY);

const stripeAppearance = {
  theme: 'night',
  variables: {
    colorPrimary:            '#4A8FC7',
    colorBackground:         '#08090B',
    colorText:               '#F0ECE2',
    colorTextSecondary:      'rgba(168,180,188,0.8)',
    colorDanger:             '#e05c5c',
    colorIconTab:            '#F0ECE2',
    colorIconTabSelected:    '#F0ECE2',
    colorIconTabHover:       '#F0ECE2',
    fontFamily:              '"Barlow Condensed", system-ui, sans-serif',
    fontSizeBase:            '16px',
    borderRadius:            '0px',
    spacingUnit:             '5px',
  },
  rules: {
    '.Input': {
      border: '1px solid rgba(240,236,226,0.15)',
      backgroundColor: '#08090B',
      padding: '14px 16px',
    },
    '.Input:focus': { border: '1px solid #4A8FC7', boxShadow: 'none', outline: 'none' },
    '.Label': {
      fontSize: '13px', letterSpacing: '2px', textTransform: 'uppercase',
      fontWeight: '600', color: 'rgba(168,180,188,0.9)', marginBottom: '7px',
    },
    '.Tab': { border: '1px solid rgba(240,236,226,0.15)', backgroundColor: '#08090B' },
    '.Tab--selected': { border: '1px solid #4A8FC7', backgroundColor: '#0d1520' },
    '.TabLabel': { color: '#F0ECE2' },
    '.TabLabel--selected': { color: '#F0ECE2' },
  },
};

// ── Date helpers ──────────────────────────────────────────────────────────────

function isValidUKPhone(raw) {
  // Strip spaces, dashes, dots, brackets
  const cleaned = raw.replace(/[\s\-().]/g, '');
  // Strip a leading + to get pure digits
  const digits = cleaned.replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return false;
  // UK numbers: +447xxx = 12 digits starting with 44; 07xxx = 11 digits starting with 0
  if (digits.startsWith('44')) return digits.length === 12;
  if (digits.startsWith('0'))  return digits.length === 11;
  return false;
}

function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
function getFirstChargeDate() { const r = new Date(); r.setDate(r.getDate() + 30); r.setHours(0, 0, 0, 0); return r; }

// ── Progress bar ──────────────────────────────────────────────────────────────

const STEPS = ['details', 'delivery', 'payment'];
const STEP_LABELS = ['Details', 'Delivery', 'Payment'];

function ProgressBar({ step }) {
  const idx = STEPS.indexOf(step);
  return (
    <div className="co-progress">
      {STEPS.map((s, i) => (
        <Fragment key={s}>
          <div className={`co-progress-step${i === idx ? ' active' : i < idx ? ' done' : ''}`}>
            <div className="co-progress-dot">{i < idx ? '✓' : i + 1}</div>
            <div className="co-progress-label">{STEP_LABELS[i]}</div>
          </div>
          {i < STEPS.length - 1 && <div className="co-progress-line" />}
        </Fragment>
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CheckoutPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const kitId    = params.get('kit');
  const kit      = KITS.find(k => k.id === kitId);

  useEffect(() => { jumpTop(); }, []);

  // Restore state after a failed redirect-based payment (Revolut Pay etc.)
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('solum_payment_retry') ?? '{}');
      if (!saved.clientSecret || !saved.form) return;
      if (params.get('resume') !== '1' && !(saved.flow === 'subscription' && saved.payInfo?.reservation_expires_at && saved.kit === kitId)) return;
      setForm(saved.form);
      setPayInfo(saved.payInfo);
      setClientSecret(saved.clientSecret);
      if (saved.kit) setActiveKitId(saved.kit);
      setStep('payment');
      if (!saved.payInfo?.reservation_expires_at) sessionStorage.removeItem('solum_payment_retry');
    } catch {}
  }, []); // eslint-disable-line

  const [form, setForm] = useState({
    first_name: '', last_name: '', email: '', phone: '',
    birth_year: '', birth_month: '',
    line1: '', line2: '', city: '', county: '', postcode: '',
  });

  const [step, setStep]           = useState('details');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [interstitial, setInterstitial] = useState(null); // null | 'upgrade' | 'addon'

  const [clientSecret, setClientSecret] = useState(null);
  const [payInfo, setPayInfo]           = useState(null);
  const [activeKitId, setActiveKitId]   = useState(kitId);

  const [inventoryAvailable, setInventoryAvailable] = useState(null);
  const [inventory, setInventory] = useState(null);
  const [switchError, setSwitchError] = useState('');
  const [waitlistState, setWaitlistState] = useState('idle');
  const [waitlistKitId, setWaitlistKitId] = useState(kitId);

  useEffect(() => {
    if (!kit) return;
    readCheckoutInventory(SUPABASE_URL, { apikey: ANON_KEY })
      .then(kits => { setInventory(kits); setInventoryAvailable(kits[kit.id]?.available ?? null); })
      .catch(() => { setInventory(null); setInventoryAvailable(null); });
  }, [kit?.id]); // eslint-disable-line

  const trackedSoldout = useRef(new Set());
  useEffect(() => {
    if (inventoryAvailable !== false || trackedSoldout.current.has(waitlistKitId)) return;
    trackedSoldout.current.add(waitlistKitId);
    captureStockEvent('soldout_viewed', { kit: waitlistKitId, checkout_flow: 'subscription' });
    captureStockEvent('soldout_detected', { kit: waitlistKitId, checkout_flow: 'subscription', stage: step === 'details' ? 'details' : 'payment', details_shared: Boolean(form.email.trim()) });
  }, [inventoryAvailable, waitlistKitId, step, form.email]);

  if (!kit || kit.comingSoon) { navigate(storefrontSectionHref('#kits')); return null; }

  const activeKit  = KITS.find(k => k.id === activeKitId) ?? kit;
  const ritualKit  = KITS.find(k => k.id === 'ritual');
  const waitlistKit = KITS.find(k => k.id === waitlistKitId) ?? kit;
  const alternativeKit = KITS.find(candidate => candidate.id !== waitlistKitId && !candidate.comingSoon && !candidate.hidden && inventory?.[candidate.id]?.available === true);

  const dispatch    = getDispatchDate();
  const arrival     = estDeliveryDate(dispatch);
  const firstCharge = getFirstChargeDate();
  const refillShip  = addDays(firstCharge, 2);
  const refillArrive = addDays(firstCharge, 4);

  function onChange(field) { return e => setForm(f => ({ ...f, [field]: e.target.value })); }

  async function switchKit(nextKitId) {
    if (loading || waitlistState === 'submitting') return;
    setLoading(true);
    setSwitchError('');
    try {
      const fresh = await readCheckoutInventory(SUPABASE_URL, { apikey: ANON_KEY });
      setInventory(fresh);
      if (fresh[nextKitId]?.available !== true) {
        setSwitchError(`${nextKitId.toUpperCase()} has just sold out or its availability could not be confirmed. You can still join the waitlist.`);
        return;
      }
      captureStockEvent('soldout_kit_switched', { from: waitlistKitId, kit: nextKitId, checkout_flow: 'subscription' });
      setActiveKitId(nextKitId);
      setWaitlistKitId(nextKitId);
      setWaitlistState('idle');
      setInventoryAvailable(true);
      setInterstitial(null);
      setClientSecret(null);
      setPayInfo(null);
      setError('');
      setStep('details');
      try { sessionStorage.removeItem('solum_payment_retry'); } catch { /* unavailable */ }
      const next = new URLSearchParams(params);
      next.set('kit', nextKitId);
      next.delete('resume');
      setParams(next, { replace: true });
      jumpTop();
    } catch {
      setSwitchError('We could not check availability. Please try switching again shortly.');
    } finally { setLoading(false); }
  }

  // ── Step navigation ───────────────────────────────────────────────────────

  function handleDetailsNext() {
    setError('');
    if (!form.first_name.trim()) { setError('First name is required.'); return; }
    const emailVal = form.email.trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      setError('Please enter a valid email address.'); return;
    }
    if (!form.birth_year) { setError('Birth year is required.'); return; }
    if (!form.birth_month) { setError('Birth month is required.'); return; }
    if (form.birth_year < 1940 || form.birth_year > 2006) {
      setError('Birth year must be between 1940 and 2006.'); return;
    }
    if (!form.phone.trim()) { setError('Phone number is required.'); return; }
    if (!isValidUKPhone(form.phone)) {
      setError('Please enter a valid UK phone number (e.g. 07700 900000 or +44 7700 900000).');
      return;
    }
    setStep('delivery');
    jumpTop();
  }

  async function handleDeliveryNext() {
    setError('');
    if (!form.line1.trim()) { setError('Address line 1 is required.'); return; }
    if (!form.city.trim())  { setError('City is required.'); return; }
    if (!form.postcode.trim()) { setError('Postcode is required.'); return; }

    setLoading(true);

    // DNS check
    try {
      const domain = form.email.trim().split('@')[1];
      const dnsRes = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`,
        { headers: { Accept: 'application/dns-json' } },
      );
      const dns = await dnsRes.json();
      if (dns.Status === 3 || !dns.Answer?.length) {
        setError(`We couldn't find a mail server for ${domain}. Please check your email.`);
        setLoading(false);
        return;
      }
    } catch { /* allow through if DNS lookup fails */ }

    setLoading(false);

    if (kit.id === 'ground') {
      setInterstitial('upgrade');
    } else {
      await initiatePayment(kit.id, []);
    }
  }

  async function initiatePayment(kId, addons = []) {
    setInterstitial(null);
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-payment-intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ANON_KEY,
          Authorization: `Bearer ${ANON_KEY}`,
        },
        body: JSON.stringify(await withReservationAttempt({
          kit_id:      kId,
          email:       form.email.trim(),
          first_name:  form.first_name.trim(),
          last_name:   form.last_name.trim() || null,
          birth_year:  form.birth_year  ? parseInt(form.birth_year,  10) : null,
          birth_month: form.birth_month ? parseInt(form.birth_month, 10) : null,
          phone:       form.phone.trim() || null,
          line1:       form.line1.trim(),
          line2:       form.line2.trim() || null,
          city:        form.city.trim(),
          county:      form.county.trim() || null,
          postcode:    form.postcode.trim(),
          addons,
        }, 'subscription')),
      });
      const data = localiseReservation(await res.json());
      if (data.error === 'reservation_expired') clearReservationAttempt('subscription');
      if (res.status === 409 && data.error === 'sold_out') {
        setWaitlistKitId(kId);
        setActiveKitId(kId);
        setInventoryAvailable(false);
        setInventory(null);
        jumpTop();
        try {
          const fresh = await readCheckoutInventory(SUPABASE_URL, { apikey: ANON_KEY });
          setInventory({ ...fresh, [kId]: { available: false, count: 0 } });
        } catch { /* recommendations require a successful fresh lookup */ }
        return;
      }
      if (res.status === 409 && data.error === 'existing_subscriber') {
        setError(
          'You already have an active subscription with this email. ' +
          'Log in to your account to manage it.',
        );
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error(data.message || data.error || 'Something went wrong. Please try again.');
      setClientSecret(data.client_secret);
      setPayInfo(data);
      setActiveKitId(kId);
      setStep('payment');
      jumpTop();
      try {
        sessionStorage.setItem('solum_payment_retry', JSON.stringify({
          clientSecret: data.client_secret, payInfo: data, form, kit: kId, flow: 'subscription',
        }));
      } catch {}
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function leavePayment(nextStep) {
    await releaseReservation(SUPABASE_URL,{apikey:ANON_KEY,Authorization:`Bearer ${ANON_KEY}`},payInfo);
    clearReservationAttempt('subscription'); setClientSecret(null); setPayInfo(null); setStep(nextStep); jumpTop();
  }

  async function handleWaitlist(e) {
    e.preventDefault();
    if (loading || waitlistState === 'submitting') return;
    const emailVal = form.email.trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) return;
    setWaitlistState('submitting');
    try {
      captureStockEvent('soldout_waitlist_attempted', { kit: waitlistKitId, checkout_flow: 'subscription' });
      const result = await saveStockWaitlist(SUPABASE_URL, { apikey: ANON_KEY }, form, waitlistKitId);
      setWaitlistState('done');
      captureStockEvent('soldout_waitlist_saved', { kit: waitlistKitId, checkout_flow: 'subscription', result: result.status });
    } catch (err) {
      captureStockEvent('soldout_waitlist_failed', { kit: waitlistKitId, checkout_flow: 'subscription', reason: err.name === 'TimeoutError' ? 'timeout' : 'request_failed' });
      setWaitlistState('error');
    }
  }

  // ── Shared props ──────────────────────────────────────────────────────────

  const summaryProps = {
    kit, activeKit, dispatch, arrival, firstCharge, refillShip, refillArrive,
    inventoryAvailable,
    showUpgradeNudge: kit.id === 'ground' && step !== 'payment',
    ritualKit,
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <nav className="co-checkout-nav">
        <SolumWordmark />
        <span className="co-checkout-nav-lock">
          <svg width="11" height="13" viewBox="0 0 11 13" fill="none" aria-hidden="true">
            <rect x="0.75" y="5.75" width="9.5" height="6.5" rx="0.75" stroke="currentColor" strokeWidth="1.5"/>
            <path d="M3 5.5V3.5a2.5 2.5 0 015 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Secure Checkout
        </span>
      </nav>

      {/* Interstitial: Upgrade to RITUAL? */}
      {interstitial === 'upgrade' && ritualKit && (
        <div className="co-overlay-step">
          <div className="co-overlay-step-inner">
            <button className="co-overlay-close" onClick={() => setInterstitial(null)}>✕</button>
            <div className="co-overlay-eyebrow">Before you go</div>
            <div className="co-overlay-title">
              Most men who start<br />with GROUND — upgrade.
            </div>
            <p className="co-overlay-body">
              The argan oil is the step that changes what your skin feels like long-term.
              Without it, you're doing 80% of the ritual. RITUAL adds the weekly oil
              treatment — the part most men say they wish they'd started with.
            </p>
            <div className="co-overlay-perks">
              <div className="co-overlay-perk">
                → <strong>Products 01–08</strong> — everything in GROUND plus argan oil
              </div>
              <div className="co-overlay-perk">
                → <strong>Weekly oil ritual</strong> — skin that stays fed, not just after the shower
              </div>
              <div className="co-overlay-perk">
                → <strong>£{ritualKit.firstBoxPrice} first box</strong>, then £{ritualKit.monthlyPrice}/mo
                — only £{ritualKit.firstBoxPrice - kit.firstBoxPrice} more to start
              </div>
            </div>
            <div className="co-overlay-actions">
              <button className="co-overlay-btn-primary" onClick={() => initiatePayment('ritual', [])}>
                Upgrade to RITUAL — £{ritualKit.firstBoxPrice} →
              </button>
              <button className="co-overlay-btn-secondary" onClick={() => setInterstitial('addon')}>
                No thanks, stay with GROUND
              </button>
              <button className="co-overlay-btn-back" onClick={() => setInterstitial(null)}>
                ← Back
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interstitial: Add mixing bowl? */}
      {interstitial === 'addon' && (
        <div className="co-overlay-step">
          <div className="co-overlay-step-inner">
            <button className="co-overlay-close" onClick={() => setInterstitial(null)}>✕</button>
            <div className="co-overlay-eyebrow">One more thing</div>
            <div className="co-overlay-title">Add a mixing<br />bowl?</div>
            <div className="co-overlay-addon">
              <div className="co-overlay-addon-info">
                <div className="co-overlay-addon-name">Silicone Mixing Bowl</div>
                <div className="co-overlay-addon-desc">
                  Mix your clay mask in the shower without mess. Rinses clean in seconds. One use, every week.
                </div>
              </div>
              <div className="co-overlay-addon-price">£10</div>
            </div>
            <div className="co-overlay-actions">
              <button
                className="co-overlay-btn-primary"
                onClick={() => initiatePayment('ground', ['mixing_bowl'])}
              >
                Yes, add it — £{kit.firstBoxPrice + 10} total →
              </button>
              <button
                className="co-overlay-btn-secondary"
                onClick={() => initiatePayment('ground', [])}
              >
                No thanks, continue to payment
              </button>
              <button className="co-overlay-btn-back" onClick={() => setInterstitial('upgrade')}>
                ← Back
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading overlay — 180 Club teaser */}
      {loading && (
        <div className="co-loading-overlay">
          <div className="co-loading-inner">
            <div className="co-loading-tag">The 180 Club</div>
            <img src={tshirtImg} alt="SOLUM 180 Tee" className="co-loading-img" />
            <div className="co-loading-title">You Can't Buy This.</div>
            <div className="co-loading-rule">Not for sale. Not in the shop. Only earned.</div>
            <p className="co-loading-body">
              Six months of continuous subscription — that's the only qualification.<br />
              Stay consistent. Do the ritual. At month six it ships with your box.
            </p>
            <div className="co-loading-spinner">
              <div className="co-loading-dot" />
              <div className="co-loading-dot" />
              <div className="co-loading-dot" />
              <span>Preparing secure payment…</span>
            </div>
          </div>
        </div>
      )}

      {/* Payment step — requires Elements context */}
      {step === 'payment' && clientSecret ? (
        <Elements stripe={stripePromise} options={{ clientSecret, appearance: stripeAppearance }}>
          <div className="co-page">
            <div className="co-left">
              <MobileHeader
                kit={activeKit}
                dispatch={dispatch}
                arrival={arrival}
                firstCharge={firstCharge}
                refillShip={refillShip}
              />
              <a className="co-back-btn" href={storefrontSectionHref('#kits')} style={{ marginTop: 0, marginBottom: 20 }}>
                ← Choose a different kit
              </a>
              <ProgressBar step="payment" />
              <StepPayment
                activeKit={activeKit}
                payInfo={payInfo}
                form={form}
                onRestart={() => leavePayment('delivery')}
                onBack={() => leavePayment('delivery')}
                onEditDetails={() => leavePayment('details')}
              />
            </div>
            <OrderSummary {...summaryProps} />
          </div>
        </Elements>
      ) : (
        <div className="co-page">
          <div className="co-left">
            <MobileHeader
              kit={activeKit}
              dispatch={dispatch}
              arrival={arrival}
              firstCharge={firstCharge}
              refillShip={refillShip}
            />
            <a className="co-back-btn" href={storefrontSectionHref('#kits')} style={{ marginTop: 0, marginBottom: 20 }}>
              ← Choose a different kit
            </a>

            {inventoryAvailable === false ? (
              <div className="co-waitlist">
                <AlternativeKitOffer kit={alternativeKit} onSwitch={switchKit} busy={loading || waitlistState === 'submitting'} subscription />
                {switchError && <p className="co-error" role="alert">{switchError}</p>}
                {waitlistState === 'done' ? (
                  <div className="co-waitlist-done">
                    <div className="co-waitlist-done-tick">✓</div>
                    <div className="co-waitlist-done-title">You're on the list.</div>
                    <div className="co-waitlist-done-body">
                      We'll email you when {waitlistKit.name} is back in stock.
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="co-waitlist-eyebrow">Sold Out</div>
                    <div className="co-waitlist-title">Get notified<br />when it's back.</div>
                    <div className="co-waitlist-body">
                      {waitlistKit.name} is temporarily out of stock. Leave your details and we'll
                      email you the moment it's available.
                    </div>
                    <form onSubmit={handleWaitlist} noValidate>
                      <div className="co-row">
                        <div className="co-field">
                          <label className="co-label">First Name</label>
                          <input
                            className="co-input"
                            value={form.first_name}
                            onChange={e => setForm(f => ({ ...f, first_name: e.target.value }))}
                            placeholder="James"
                          />
                        </div>
                        <div className="co-field">
                          <label className="co-label">Last Name</label>
                          <input
                            className="co-input"
                            value={form.last_name}
                            onChange={e => setForm(f => ({ ...f, last_name: e.target.value }))}
                            placeholder="Smith"
                          />
                        </div>
                      </div>
                      <div className="co-field">
                        <label className="co-label">Email</label>
                        <input
                          className="co-input"
                          type="email"
                          value={form.email}
                          onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                          placeholder="james@example.com"
                          required
                        />
                      </div>
                      {waitlistState === 'error' && (
                        <div className="co-error">Something went wrong — please try again.</div>
                      )}
                      <button
                        type="submit"
                        className="co-waitlist-submit"
                        disabled={loading || waitlistState === 'submitting'}
                      >
                        {waitlistState === 'submitting' ? 'Saving…' : 'Notify Me When Available →'}
                      </button>
                    </form>
                  </>
                )}
              </div>
            ) : (
              <>
                <ProgressBar step={step} />

                {step === 'details' && (
                  <StepDetails
                    form={form}
                    onChange={onChange}
                    onNext={handleDetailsNext}
                    loading={loading}
                    error={error}
                  />
                )}

                {step === 'delivery' && (
                  <StepDelivery
                    form={form}
                    onChange={onChange}
                    onBack={() => { setError(''); setStep('details'); jumpTop(); }}
                    onNext={handleDeliveryNext}
                    loading={loading}
                    error={error}
                    dispatch={dispatch}
                    arrival={arrival}
                  />
                )}
              </>
            )}
          </div>

          <OrderSummary {...summaryProps} />
        </div>
      )}
    </>
  );
}
