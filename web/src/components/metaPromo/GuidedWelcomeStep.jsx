import { useEffect, useRef, useState } from 'react';
import { META_PROMO_CONSENT } from '../../lib/metaPromo.js';
import { useMetaPromo } from './metaPromoContext.js';

export default function GuidedWelcomeStep({ kit, headingRef, checkoutHref, onCheckout, onClaimed }) {
  const { submitClaim } = useMetaPromo();
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [code, setCode] = useState('');
  const active = useRef(false);
  const contactEmail = email.trim().toLowerCase();
  const recoveryNotice = recovery?.email === contactEmail ? recovery.notice : '';

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function claim(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await submitClaim({ email: contactEmail, kit: kit.id, consent, code: recoveryNotice ? code : undefined });
      if (!active.current) return;
      if (result?.recoveryNotice) {
        setRecovery({ email: contactEmail, notice: result.recoveryNotice });
        setCode('');
        return;
      }
      onClaimed();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="guided-welcome-step ph-no-capture" aria-labelledby="guided-welcome-title">
      <h1 ref={headingRef} id="guided-welcome-title" tabIndex={-1}>Unlock 10% off your first order</h1>
      <p className="guided-welcome-price"><span>{kit.name}</span> <strong>£{(kit.firstBoxPrice * 0.9).toFixed(2)}</strong> with the offer <span>· Regular price £{kit.firstBoxPrice}</span></p>
      <form className="guided-welcome-form" onSubmit={claim}>
        <label htmlFor="guided-welcome-email">Email address</label>
        <input id="guided-welcome-email" required type="email" autoComplete="email" value={email}
          aria-describedby="guided-welcome-hint" onChange={(event) => setEmail(event.target.value)} disabled={busy} />
        <p id="guided-welcome-hint">Use the email you’ll pay with, including for express checkout.</p>
        {recoveryNotice ? (
          <>
            <p role="status">{recoveryNotice}</p>
            <label htmlFor="guided-welcome-code">Welcome code</label>
            <input id="guided-welcome-code" required type="text" autoComplete="off" value={code}
              onChange={(event) => setCode(event.target.value)} disabled={busy} />
          </>
        ) : (
          <label className="meta-promo-consent">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />
            <span>{META_PROMO_CONSENT} <small>(optional)</small></span>
          </label>
        )}
        {error && <p className="meta-promo-error" role="alert">{error}</p>}
        <button type="submit" className="guided-primary" disabled={busy}>
          {busy ? 'Applying your offer…' : recoveryNotice ? 'Apply code and continue' : 'Apply 10% and continue'}
        </button>
      </form>
      <a className="guided-secondary guided-welcome-skip" href={busy ? undefined : checkoutHref} onClick={busy ? undefined : onCheckout}
        aria-disabled={busy || undefined}>Continue without the offer</a>
    </section>
  );
}
