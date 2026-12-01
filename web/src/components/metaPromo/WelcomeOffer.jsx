import { useMetaPromo } from './metaPromoContext.js';

export default function WelcomeOffer({ prominent = false }) {
  const { welcome, welcomeAvailable, promo, sharedOffer } = useMetaPromo();
  const className = prominent ? 'guided-offer-panel' : 'guided-preview-offer';
  if (sharedOffer) return promo?.valid ? <p className={className}><strong>{promo.discount_percent}% first-order saving applied.</strong></p> : null;
  if (!welcomeAvailable && (welcome || !import.meta.env.DEV)) return null;
  return (
    <p className={className}>
      <strong>Your SOLUM welcome.</strong>{' '}
      {promo?.valid ? '10% off your first order applied.' : 'Save 10% on your first order when you choose a kit.'}
    </p>
  );
}
