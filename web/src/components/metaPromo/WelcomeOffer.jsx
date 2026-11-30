import { useMetaPromo } from './metaPromoContext.js';

export default function WelcomeOffer({ kit, guided = false }) {
  const { welcome, eligible, promo, reopen } = useMetaPromo();
  const className = guided ? 'guided-preview-offer' : 'meta-promo-inline';
  if (welcome && eligible) {
    return (
      <p className={className}>
        <strong>Your SOLUM welcome.</strong>{' '}
        {promo?.valid ? 'Your 10% welcome saving will apply at checkout.' : (
          <button className={guided ? 'guided-text' : undefined} type="button" onClick={() => reopen({ kit })}>
            Claim 10% off your first order
          </button>
        )}
      </p>
    );
  }
  if (welcome || !import.meta.env.DEV) return null;
  const devOffer = new URL(kit ? '/buy' : '/#kits', 'https://dev.d3pa095gzazg3c.amplifyapp.com');
  if (kit) devOffer.searchParams.set('kit', kit);
  return (
    <p className={className}>
      <strong>Your SOLUM welcome.</strong> Enjoy 10% off your first order.{' '}
      <small><a href={devOffer.href}>Try the offer on dev</a></small>
    </p>
  );
}
