// Mirror the UK postcode format accepted by basket fulfilment.
const UK_POSTCODE = /^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})$/i;

function isValidUKPhone(raw) {
  const digits = raw.replace(/[\s\-().]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return false;
  if (digits.startsWith('44')) return digits.length === 12;
  if (digits.startsWith('0')) return digits.length === 11;
  return false;
}

export function checkoutContactError(form, { checkUKPhone = false } = {}) {
  const email = form.email?.trim() ?? '';
  const firstName = form.first_name?.trim() ?? '';
  if (!firstName) return { field: 'first_name', reason: 'first_name_required', message: 'First name is required.' };
  if (firstName.length > 120) return { field: 'first_name', reason: 'first_name_too_long', message: 'Use up to 120 characters for your first name.' };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { field: 'email', reason: 'email_invalid', message: 'Please enter a valid email address.' };
  }
  if (checkUKPhone && form.phone?.trim() && !isValidUKPhone(form.phone)) {
    return { field: 'phone', reason: 'phone_invalid', message: 'Enter a UK phone number, for example 07700 900000.' };
  }
  return null;
}

export function checkoutDeliveryError(form) {
  const line1 = form.line1?.trim() ?? '';
  const city = form.city?.trim() ?? '';
  const postcode = form.postcode?.trim() ?? '';
  if (!line1) return { field: 'line1', reason: 'address_required', message: 'Address line 1 is required.' };
  if (line1.length > 120) return { field: 'line1', reason: 'address_too_long', message: 'Use up to 120 characters for address line 1.' };
  if (!city) return { field: 'city', reason: 'city_required', message: 'City is required.' };
  if (city.length > 120) return { field: 'city', reason: 'city_too_long', message: 'Use up to 120 characters for your town or city.' };
  if (!postcode) return { field: 'postcode', reason: 'postcode_required', message: 'Postcode is required.' };
  if (!UK_POSTCODE.test(postcode)) return { field: 'postcode', reason: 'postcode_invalid', message: 'Enter a valid UK postcode, for example SW1A 1AA.' };
  return null;
}
