import { useState } from 'react';
import { META_PROMO_CONSENT } from '../../lib/metaPromo.js';
import PromoCode from './PromoCode.jsx';
import { useMetaPromo } from './metaPromoContext.js';

export default function GuidedWelcomeStep({ kit, price, headingRef, checkoutHref, onCheckout, previewHref }) {
  const { promo, submitClaim } = useMetaPromo();
  const [email, setEmail] = useState(promo?.email ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const [code, setCode] = useState('');

  async function claim(event) {
    event.preventDefault();
    if (busy || previewHref) return;
    setBusy(true);
    setError('');
    try {
      const result = await submitClaim({ email, kit: kit.id, consent, code: recoveryNotice ? code : undefined });
      if (result?.recoveryNotice) setRecoveryNotice(result.recoveryNotice);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="guided-welcome-step ph-no-capture" aria-labelledby="guided-welcome-title">
      <h1 ref={headingRef} id="guided-welcome-title" tabIndex={-1}>Your SOLUM welcome</h1>
      <p className="guided-note">Your selected kit · {kit.name} · {price}</p>
      {promo?.valid ? (
        <>
          <h2>10% applied.</h2>
          <p role="status">{promo.email_delivery === 'sent'
            ? 'We’ve emailed a copy of your code.'
            : 'Copy your code to keep it handy.'}</p>
          <PromoCode code={promo.code} compact />
          <div className="guided-actions">
            <a className="guided-primary" href={checkoutHref} onClick={onCheckout}>Continue to checkout</a>
          </div>
        </>
      ) : (
        <>
          <h2>10% off your first order</h2>
          <p role={recoveryNotice ? 'status' : undefined}>{recoveryNotice || 'Enter your email to apply the saving and get a copy of your personal code.'}</p>
          <form className="guided-welcome-form" onSubmit={claim}>
            <label htmlFor="guided-welcome-email">Email address</label>
            <input id="guided-welcome-email" required type="email" autoComplete="email" inputMode="email" value={email}
              onChange={(event) => setEmail(event.target.value)} disabled={busy || Boolean(previewHref)} />
            {previewHref ? (
              <>
                <p className="guided-note">Local preview. Use hosted dev to test the email claim.</p>
                <a className="guided-primary" href={previewHref} target="_blank" rel="noreferrer">Open this step on dev</a>
              </>
            ) : (
              <>
                {recoveryNotice ? (
                  <>
                    <label htmlFor="guided-welcome-code">Welcome code</label>
                    <input id="guided-welcome-code" required type="text" autoComplete="off" value={code}
                      onChange={(event) => setCode(event.target.value)} disabled={busy} />
                  </>
                ) : <label className="meta-promo-consent">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />
                  <span>{META_PROMO_CONSENT} <small>(optional)</small></span>
                </label>}
                {error && <p className="meta-promo-error" role="alert">{error}</p>}
                <button type="submit" className="guided-primary" disabled={busy}>{busy ? 'Checking your offer…' : recoveryNotice ? 'Apply my code' : 'Claim my welcome offer'}</button>
              </>
            )}
          </form>
          {!busy && <a className="guided-text" href={checkoutHref} onClick={onCheckout}>Continue without the offer</a>}
        </>
      )}
    </section>
  );
}
