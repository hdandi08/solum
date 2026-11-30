# First-order welcome

- [ ] Qualify a visit when a shopper opens a specific guided kit. Use the existing session-level event deduplication.
- [ ] Add an independent welcome campaign on dev. Check paid order history at claim and before a new payment attempt. Keep the existing reserved total and refund handling.
- [ ] Let shoppers explicitly claim 10% or apply a code with the matching email. Display the saving before card or wallet payment.
- [ ] Send the welcome code and a dev kit link through Resend. Keep one message per claim and use the provider's idempotency key for retries.
- [ ] Record a lead on a successful new claim. Keep that event separate from kit views and avoid putting emails or codes in the analytics properties.
- [ ] Validate payment totals, returning buyer rejection, code recovery, email retry behavior and the local browser flow.
