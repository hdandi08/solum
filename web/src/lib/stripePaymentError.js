export const RETRY_PAYMENT_MESSAGE = 'We couldn’t confirm your payment. Please try again below.';
export const RETRY_WALLET_MESSAGE = 'We couldn’t confirm your wallet payment. Try again or pay by card.';

const BANK_VERIFICATION_MESSAGE = 'Your bank couldn’t verify this payment. Try again and complete the security check, or use another card.';
const BANK_RETRY_MESSAGE = 'Your bank couldn’t process the payment. Try again in a moment or use another card.';
const CARD_DECLINED_MESSAGE = 'This card was declined. Try another payment method or contact your bank.';

const messages = {
  insufficient_funds: 'This card has insufficient funds. Try another card or payment method.',
  expired_card: 'This card has expired. Try another card or payment method.',
  authentication_required: BANK_VERIFICATION_MESSAGE,
  authentication_not_handled: BANK_VERIFICATION_MESSAGE,
  payment_intent_authentication_failure: BANK_VERIFICATION_MESSAGE,
  issuer_not_available: BANK_RETRY_MESSAGE,
  processing_error: BANK_RETRY_MESSAGE,
  try_again_later: BANK_RETRY_MESSAGE,
  card_velocity_exceeded: 'This card has reached a spending limit. Try another payment method or contact your bank.',
  card_not_supported: 'This card doesn’t support this purchase. Try another card or payment method.',
  currency_not_supported: 'This card doesn’t support payments in GBP. Try another card or payment method.',
  incomplete_number: 'Your card number is incomplete.',
  incomplete_expiry: 'Enter the full expiry date on your card.',
  incomplete_cvc: 'Enter the full security code on your card.',
  invalid_expiry_month: 'Check the expiry date on your card and try again.',
  invalid_expiry_year: 'Check the expiry date on your card and try again.',
  incorrect_number: 'Check your card number and try again.',
  invalid_number: 'Check your card number and try again.',
  incorrect_cvc: 'Check the security code on your card and try again.',
  invalid_cvc: 'Check the security code on your card and try again.',
  incorrect_zip: 'Check your card’s billing postcode, or try another payment method.',
  duplicate_transaction: 'This payment may already have gone through. Check for an order confirmation before trying again.',
};

export function stripeDeclineCode(error) {
  return error.decline_code ?? (error.code === 'card_declined' ? error.payment_intent?.last_payment_error?.decline_code : undefined);
}

export function stripePaymentErrorMessage(elements, error, { focusCard = true, fallbackMessage = RETRY_PAYMENT_MESSAGE } = {}) {
  const decline = stripeDeclineCode(error);
  const code = decline ?? error.code;

  if (focusCard && ['incomplete_number', 'invalid_number', 'incorrect_number'].includes(code)) {
    elements.getElement('payment')?.focus();
  }
  if (Object.hasOwn(messages, code)) return messages[code];
  // Unmapped issuer declines can contain details that Stripe advises keeping private.
  if (decline || code === 'card_declined' || error.type === 'card_error') return CARD_DECLINED_MESSAGE;
  if (error.type && error.type !== 'validation_error') return fallbackMessage;
  return error.message || fallbackMessage;
}
