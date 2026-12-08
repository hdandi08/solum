# First-order welcome

- [x] Qualify a visit when a shopper opens a specific guided kit. Use the existing session-level event deduplication.
- [x] Add an independent welcome campaign on dev. Check paid order history at claim and before a new payment attempt. Keep the existing reserved total and refund handling.
- [x] Let shoppers explicitly claim 10% or apply a code with the matching email. Display the saving before card or wallet payment.
- [x] Send the welcome code and a dev kit link through Resend. Keep one message per claim and use the provider's idempotency key for retries.
- [x] Record a lead on a successful new claim. Keep that event separate from kit views and avoid putting emails or codes in the analytics properties.
- [x] Validate payment totals, returning buyer rejection, code recovery, email retry behavior and the local browser flow.

Gift shoppers go straight to the kits. RITUAL leads the guide recommendation and kit list. The local preview links to the hosted dev offer for claims and payment testing.
