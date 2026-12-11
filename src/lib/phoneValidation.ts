/**
 * Phone number validation and E.164 standardization helper for Egypt & International formats.
 */

export interface PhoneValidationResult {
  isValid: boolean;
  formattedNumber: string; // E.164 format (+201012345678)
  displayFormat: string;   // Local or readable format
  error?: string;
}

export function validateAndFormatPhone(phone: string, defaultCountryCode: string = '+20'): PhoneValidationResult {
  if (!phone || typeof phone !== 'string') {
    return {
      isValid: false,
      formattedNumber: '',
      displayFormat: '',
      error: 'Phone number is required.'
    };
  }

  // Remove spaces, hyphens, and parenthesis
  let clean = phone.trim().replace(/[\s\-\(\)]/g, '');

  if (!clean) {
    return {
      isValid: false,
      formattedNumber: '',
      displayFormat: '',
      error: 'Please enter a valid phone number.'
    };
  }

  // 1. Check if Egyptian local mobile (e.g. 01012345678, 011..., 012..., 015...)
  const egLocalMatch = clean.match(/^0(1[0125]\d{8})$/);
  if (egLocalMatch) {
    return {
      isValid: true,
      formattedNumber: `+20${egLocalMatch[1]}`,
      displayFormat: `0${egLocalMatch[1]}`
    };
  }

  // 2. Check if Egyptian with +20 prefix (e.g. +201012345678 or 201012345678)
  const egIntlMatch = clean.match(/^(\+?20)(1[0125]\d{8})$/);
  if (egIntlMatch) {
    return {
      isValid: true,
      formattedNumber: `+20${egIntlMatch[2]}`,
      displayFormat: `+20 ${egIntlMatch[2]}`
    };
  }

  // 3. International number in standard E.164 format (e.g. +966501234567, +14155552671)
  if (clean.startsWith('+')) {
    const intlDigits = clean.substring(1);
    if (/^\d{8,15}$/.test(intlDigits)) {
      return {
        isValid: true,
        formattedNumber: clean,
        displayFormat: clean
      };
    }
  }

  // 4. If digits only without + (fallback to adding defaultCountryCode)
  if (/^\d{9,14}$/.test(clean)) {
    const formatted = `${defaultCountryCode}${clean.replace(/^0+/, '')}`;
    return {
      isValid: true,
      formattedNumber: formatted,
      displayFormat: formatted
    };
  }

  return {
    isValid: false,
    formattedNumber: clean,
    displayFormat: clean,
    error: 'Please enter a valid mobile number (e.g., 01012345678 or +201012345678).'
  };
}
