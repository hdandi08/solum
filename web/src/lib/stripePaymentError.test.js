import { expect, it, vi } from 'vitest';
import { stripePaymentErrorMessage } from './stripePaymentError.js';

it.each([
  ['insufficient funds', { code: 'card_declined', decline_code: 'insufficient_funds' }, 'This card has insufficient funds. Try another card or payment method.'],
  ['expired card', { code: 'expired_card' }, 'This card has expired. Try another card or payment method.'],
  ['bank authentication', { code: 'payment_intent_authentication_failure' }, 'Your bank couldn’t verify this payment. Try again and complete the security check, or use another card.'],
  ['temporary issuer failure', { code: 'card_declined', decline_code: 'issuer_not_available' }, 'Your bank couldn’t process the payment. Try again in a moment or use another card.'],
  ['decline nested on the intent', { code: 'card_declined', payment_intent: { last_payment_error: { decline_code: 'insufficient_funds' } } }, 'This card has insufficient funds. Try another card or payment method.'],
  ['an existing payment', { code: 'card_declined', decline_code: 'duplicate_transaction' }, 'This payment may already have gone through. Check for an order confirmation before trying again.'],
  ['an unspecified card decline', { type: 'card_error' }, 'This card was declined. Try another payment method or contact your bank.'],
  ['a private decline reason', { code: 'card_declined', decline_code: 'fraudulent' }, 'This card was declined. Try another payment method or contact your bank.'],
])('shows safe recovery guidance for %s', (_label, error, message) => {
  expect(stripePaymentErrorMessage(null, { ...error, message: 'Something went wrong.' }, { focusCard: false })).toBe(message);
});

it('preserves Stripe’s incomplete-card message and focuses the card form', () => {
  const focus = vi.fn();
  const elements = { getElement: () => ({ focus }) };
  const message = stripePaymentErrorMessage(elements, {
    code: 'incomplete_number',
    type: 'validation_error',
    message: 'Your card number is incomplete.',
  });

  expect(message).toBe('Your card number is incomplete.');
  expect(focus).toHaveBeenCalledOnce();
});
