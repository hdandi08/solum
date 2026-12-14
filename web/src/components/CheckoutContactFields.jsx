export default function CheckoutContactFields({ form, onChange, required = false }) {
  return (
    <>
      <h2 id="card-contact-heading" className="co-step-heading">Contact &amp; delivery</h2>
      <div className="co-row">
        <div className="co-field">
          <label className="co-label" htmlFor="buy-card-first-name">First Name</label>
          <input id="buy-card-first-name" className="co-input" type="text" value={form.first_name ?? ''} onChange={onChange('first_name')} placeholder="James" autoComplete="given-name" data-testid="first-name" required={required} />
        </div>
        <div className="co-field">
          <label className="co-label" htmlFor="buy-card-last-name">Last Name <span className="co-label-opt">optional</span></label>
          <input id="buy-card-last-name" className="co-input" type="text" value={form.last_name ?? ''} onChange={onChange('last_name')} placeholder="Smith" autoComplete="family-name" />
        </div>
      </div>

      <div className="co-field">
        <label className="co-label" htmlFor="buy-contact-email">Email</label>
        <input id="buy-contact-email" className="co-input" type="email" value={form.email ?? ''} onChange={onChange('email')} placeholder="james@example.com" autoComplete="email" data-testid="email" required={required} />
      </div>

      <div className="co-field">
        <label className="co-label" htmlFor="buy-card-phone">Phone <span className="co-label-opt">optional · for delivery updates</span></label>
        <input id="buy-card-phone" className="co-input" type="tel" value={form.phone ?? ''} onChange={onChange('phone')} placeholder="+44 7700 900000" autoComplete="tel" data-testid="phone" />
      </div>

      <h3 className="co-step-heading">Delivery address</h3>
      <p className="co-step-subhead">UK addresses only.</p>
      <div className="co-field">
        <label className="co-label" htmlFor="buy-card-line1">Address Line 1</label>
        <input id="buy-card-line1" className="co-input" type="text" value={form.line1 ?? ''} onChange={onChange('line1')} placeholder="14 Example Street" autoComplete="address-line1" data-testid="line1" required={required} />
      </div>
      <div className="co-field">
        <label className="co-label" htmlFor="buy-card-line2">Address Line 2 <span className="co-label-opt">optional</span></label>
        <input id="buy-card-line2" className="co-input" type="text" value={form.line2 ?? ''} onChange={onChange('line2')} placeholder="Flat 2" autoComplete="address-line2" />
      </div>
      <div className="co-row">
        <div className="co-field">
          <label className="co-label" htmlFor="buy-card-city">City / Town</label>
          <input id="buy-card-city" className="co-input" type="text" value={form.city ?? ''} onChange={onChange('city')} placeholder="London" autoComplete="address-level2" data-testid="city" required={required} />
        </div>
        <div className="co-field">
          <label className="co-label" htmlFor="buy-card-postcode">Postcode</label>
          <input id="buy-card-postcode" className="co-input" type="text" value={form.postcode ?? ''} onChange={onChange('postcode')} placeholder="SW1A 1AA" autoComplete="postal-code" style={{ textTransform: 'uppercase' }} data-testid="postcode" required={required} />
        </div>
      </div>
      <div className="co-field">
        <label className="co-label" htmlFor="buy-card-county">County <span className="co-label-opt">optional</span></label>
        <input id="buy-card-county" className="co-input" type="text" value={form.county ?? ''} onChange={onChange('county')} placeholder="Buckinghamshire" autoComplete="address-level1" />
      </div>
    </>
  );
}
