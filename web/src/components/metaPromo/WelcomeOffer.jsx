import { useMetaPromo } from './metaPromoContext.js';

export default function WelcomeOffer({ prominent = false }) {
  const { welcome, welcomeAvailable, promo } = useMetaPromo();
  if (!welcomeAvailable && (welcome || !import.meta.env.DEV)) return null;
  return (
    <p className={prominent ? 'guided-offer-panel' : 'guided-preview-offer'}>
      <strong>Your SOLUM welcome.</strong>{' '}
      {promo?.valid ? '10% off your first order applied.' : 'Save 10% on your first order when you choose a kit.'}
    </p>
  );
}
