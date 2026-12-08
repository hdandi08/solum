import { capture } from '../lib/analytics.js';

const PHONE = '0333 050 2313';
const EMAIL = 'contact@bysolum.com';

const CSS = `
.contact-body { max-width: 1000px; margin: 0 auto; padding: 48px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 1px; background: var(--line); border: 1px solid var(--line); }
.contact-card { background: var(--char); padding: 36px 32px; display: flex; flex-direction: column; gap: 10px; }
.contact-card-label { font-size: 11px; letter-spacing: 4px; text-transform: uppercase; color: var(--stone); font-weight: 600; }
.contact-card-value { font-family: 'Bebas Neue', sans-serif; font-size: 28px; letter-spacing: .05em; color: var(--bone); line-height: 1.1; text-decoration: none; }
a.contact-card-value:hover { color: var(--blit); }
.contact-card-note { font-size: 14px; font-weight: 300; color: var(--mist); line-height: 1.6; }
@media (max-width: 700px) {
  .contact-body { padding: 16px; grid-template-columns: minmax(0, 1fr); }
  .contact-card { padding: 24px 20px; }
  .contact-card-value { font-size: clamp(23px, 6.5vw, 28px); overflow-wrap: anywhere; }
}
`;

export default function ContactMethods() {
  return (
    <>
      <style>{CSS}</style>
      <div className="contact-body">
        <div className="contact-card">
          <span className="contact-card-label">Email</span>
          <a
            className="contact-card-value"
            href={`mailto:${EMAIL}`}
            onClick={() => capture('contact_email_clicked')}
          >
            {EMAIL}
          </a>
          <p className="contact-card-note">
            Orders, delivery, returns, product questions. Include your order
            number if you have one.
          </p>
        </div>

        {PHONE ? (
          <div className="contact-card">
            <span className="contact-card-label">Phone</span>
            <a
              className="contact-card-value"
              href={`tel:${PHONE.replace(/\s/g, '')}`}
              onClick={() => capture('contact_phone_clicked')}
            >
              {PHONE}
            </a>
            <p className="contact-card-note">
              Monday to Friday, 9am to 5pm UK time. If we miss you, leave a
              message and we call back.
            </p>
          </div>
        ) : (
          <div className="contact-card">
            <span className="contact-card-label">Instagram</span>
            <a
              className="contact-card-value"
              href="https://instagram.com/bysolum.body"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => capture('contact_instagram_clicked')}
            >
              @bysolum.body
            </a>
            <p className="contact-card-note">
              DMs open. Quick questions about the ritual land fastest here.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
