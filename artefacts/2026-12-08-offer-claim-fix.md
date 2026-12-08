# Offer claim repair and recommendation price

Keep the email claim form. Apply the server-checked WELCOME10 public offer on submit, independently of saving the email. Email capture runs separately with optional marketing consent. Existing customers and multiple emails in one browser can receive the offer. Linked public rates and affiliate exclusions remain unchanged.

The old private claim path rejects a different email after a browser already claimed, rejects paid customers, and may require inbox recovery. Retain private code recovery for historical codes; new claims use a public offer with independent grants per checkout request. Original payment retries, private grant bindings and paid snapshots remain immutable.

Store new contact submissions in service-only `shared_offer_leads`, uniquely by email and public code. Do not wait for email delivery or send an email during capture. Saving failure must not undo a checked discount or block checkout. Preserve affirmative consent on repeat submissions.

Recommendation “Explore kits” includes the GROUND starting price (£65 ordinarily; the actual discounted price for an applied offer). Product imagery approved in commit27ef4ad has been pushed to master and Amplify399 succeeded; production crawler HTML and gallery checked with payment/email transports blocked.

Validation: 381 frontend unit tests; 30 desktop/mobile offer browser checks, including failed/slow capture, repeat-email browser, affiliate exclusion, linked rates, discounted wallet and expired cached private claims. 253 Deno runtime checks. New SQL fixtures passed in rollback-only DEV and production transactions; temporary production fixture aliases rolled back, real WELCOME151/WELCOME201 untouched. Review also corrected private claim-specific expiry metadata.
