import { useMetaPromo } from './metaPromoContext.js';

export default function WelcomeOffer({ prominent = false }) {
  const { welcomeAvailable, promo, sharedOffer, retryOffer } = useMetaPromo();
  const className = prominent ? 'guided-offer-panel' : 'guided-preview-offer';
  if (sharedOffer) {
    if (promo?.valid) return <p className={className}><strong>{promo.discount_percent}% saving applied.</strong></p>;
    if (sharedOffer.pending) return <p className={className} role="status">Checking your offer…</p>;
    if (sharedOffer.retryable) return (
      <div className={className}>
        <p role="status">We couldn’t verify your offer right now.</p>
        <button className="guided-text" type="button" onClick={retryOffer}>Try offer again</button>
      </div>
    );
    return null;
  }
  if (!welcomeAvailable) return null;
  return (
    <p className={className}>
      <strong>Your SOLUM welcome.</strong>{' '}
      {promo?.valid ? '10% off your order applied.' : 'Get 10% off your order before checkout.'}
    </p>
  );
}
