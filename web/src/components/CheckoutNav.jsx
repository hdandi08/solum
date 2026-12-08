import SolumWordmark from './SolumWordmark.jsx';

export default function CheckoutNav() {
  return (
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
  );
}
