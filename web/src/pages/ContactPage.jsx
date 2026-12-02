import Nav from '../components/Nav';
import SolumFooter from '../components/SolumFooter';
import useStorefrontScroll from '../hooks/useStorefrontScroll.js';
import ContactMethods from '../components/ContactMethods.jsx';

const CSS = `
.contact-page { background: var(--black); min-height: 100vh; padding-top: 64px; }
.contact-hero { border-bottom: 1px solid var(--line); padding: 64px 48px 48px; max-width: 1000px; margin: 0 auto; }
.contact-hero-eyebrow { font-size: 11px; letter-spacing: 5px; text-transform: uppercase; color: var(--blit); font-weight: 600; margin-bottom: 16px; display: block; }
.contact-hero-title { font-family: 'Bebas Neue', sans-serif; font-size: clamp(40px, 6vw, 72px); letter-spacing: .04em; color: var(--bone); line-height: 1; margin-bottom: 16px; }
.contact-hero-sub { font-size: 16px; font-weight: 300; color: var(--mist); line-height: 1.7; max-width: 560px; }
.contact-meta { max-width: 1000px; margin: 0 auto; padding: 0 48px 72px; }
.contact-meta-block { border: 1px solid var(--line); padding: 24px 28px; margin-top: 24px; }
.contact-meta-title { font-size: 11px; letter-spacing: 4px; text-transform: uppercase; color: var(--stone); font-weight: 600; margin-bottom: 10px; }
.contact-meta-text { font-size: 14px; font-weight: 300; color: var(--mist); line-height: 1.7; }
@media (max-width: 700px) {
  .contact-hero { padding: 48px 24px 36px; }
  .contact-meta { padding: 0 24px 56px; }
}
`;

export function ContactContent({ headingRef } = {}) {
  return (
    <>
      <style>{CSS}</style>
      <div className="contact-hero">
        <span className="contact-hero-eyebrow">We answer fast.</span>
        <h1 className="contact-hero-title" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>Contact SOLUM.</h1>
        <p className="contact-hero-sub">
          Question about your order, the ritual, or which kit to start with?
          Reach us directly. A real person replies, usually within one working day.
        </p>
      </div>

      <ContactMethods />

      <div className="contact-meta">
        <div className="contact-meta-block">
          <div className="contact-meta-title">Returns &amp; Refunds</div>
          <p className="contact-meta-text">
            14-day returns on unopened products. Email us with your order
            number and we'll send instructions. Full policy in our{' '}
            <a href="/terms#s7" style={{ color: 'var(--blit)' }}>Terms</a>.
          </p>
        </div>
        <div className="contact-meta-block">
          <div className="contact-meta-title">Company</div>
          <p className="contact-meta-text">
            Bysolum Limited · Company No. 17117056 · Registered in England and Wales<br />
            Gerrards Cross, Buckinghamshire, SL9 7HW · bysolum.co.uk
          </p>
        </div>
      </div>
    </>
  );
}

export default function ContactPage() {
  useStorefrontScroll();
  return (
    <>
      <Nav clientNavigation />
      <main className="contact-page"><ContactContent /></main>
      <SolumFooter />
    </>
  );
}
