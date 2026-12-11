import { useLocation } from 'react-router-dom';
import CheckoutProof from './CheckoutProof.jsx';

export default function BuyIntroduction({ kitId }) {
  const { state } = useLocation();
  const fromSite = state?.checkoutEntry === 'site';

  return (
    <div className={fromSite ? 'by-intro' : 'by-intro by-intro-direct'}>
      <h1 className="by-intro-head">{fromSite ? 'Checkout' : 'Clean that lasts. Confidence that shows.'}</h1>
      {!fromSite && <>
        <p className="by-intro-sub">The guided shower routine for men. Ten minutes, scalp to toe, every step laid out, so it becomes a habit you keep.</p>
        <p className="by-intro-value"><strong>Signature scent · Cedarwood + Vetiver</strong></p>
      </>}
      <CheckoutProof kitId={kitId} condensed esquireWordmark={!fromSite} />
    </div>
  );
}
