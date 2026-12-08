import { useMetaPromo } from './metaPromoContext.js';

export default function WelcomeOffer({ prominent = false }) {
  const { welcomeAvailable, promo, sharedOffer } = useMetaPromo();
  const className = prominent ? 'guided-offer-panel' : 'guided-preview-offer';
  if (sharedOffer) return promo?.valid ? <p className={className}><strong>{promo.discount_percent}% saving applied.</strong></p> : null;
  if (!welcomeAvailable) return null;
  return (
    <p className={className}>
      <strong>Your SOLUM welcome.</strong>{' '}
      {promo?.valid ? '10% off your order applied.' : 'Get 10% off your order before checkout.'}
    </p>
  );
}
