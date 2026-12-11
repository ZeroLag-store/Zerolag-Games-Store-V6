/**
 * Centralized, security-conscious error mapping for Firebase Auth and backend authentication errors.
 * Converts Firebase error codes and raw errors into user-friendly messages without exposing
 * internal implementation details or enabling unnecessary account-enumeration vulnerabilities.
 */

export function mapAuthError(error: any): string {
  if (!error) return 'An unexpected error occurred. Please try again.';

  let raw = '';
  if (typeof error === 'string') {
    raw = error;
  } else if (error?.code && typeof error.code === 'string') {
    raw = error.code;
  } else if (error?.message && typeof error.message === 'string') {
    raw = error.message;
  }

  const lower = raw.toLowerCase();

  // Pattern matching for various Firebase & network errors
  if (lower.includes('email-already-in-use') || lower.includes('email-already-exists')) {
    return 'An account with this email address already exists. Please log in or use the "Forgot Password" link to recover your account.';
  }

  if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
    return 'The email or password you entered is incorrect. Please check your credentials and try again.';
  }

  if (lower.includes('invalid-email')) {
    return 'Please enter a valid email address format (e.g. name@example.com).';
  }

  if (lower.includes('user-disabled')) {
    return 'This account has been suspended or disabled. Please contact ZeroLag Games Store support via WhatsApp or email for assistance.';
  }

  if (lower.includes('too-many-requests')) {
    return 'Too many unsuccessful attempts. For your security, access is temporarily locked. Please wait a few minutes or reset your password.';
  }

  if (lower.includes('weak-password')) {
    return 'Please choose a stronger password with at least 8 characters, including numbers and symbols.';
  }

  if (lower.includes('operation-not-allowed')) {
    return 'This authentication method is currently not enabled. Please check Firebase Console Authentication provider settings.';
  }

  if (lower.includes('invalid-verification-code') || lower.includes('invalid-code')) {
    return 'The SMS verification code is incorrect. Please check the 6-digit code sent to your phone and try again.';
  }

  if (lower.includes('code-expired')) {
    return 'The verification code has expired. Please request a new verification code.';
  }

  if (lower.includes('invalid-phone-number')) {
    return 'The phone number entered is invalid. Please ensure the country code (e.g., +20 for Egypt) is included.';
  }

  if (lower.includes('quota-exceeded')) {
    return 'SMS quota exceeded for today. Please contact support or try again later.';
  }

  if (lower.includes('captcha-check-failed')) {
    return 'reCAPTCHA verification failed. Please refresh the page and try again.';
  }

  if (lower.includes('missing-phone-number')) {
    return 'A valid phone number is required for SMS verification.';
  }

  if (lower.includes('requires-recent-login')) {
    return 'For your security, this action requires you to re-authenticate. Please log in again to continue.';
  }

  if (lower.includes('user-token-expired') || lower.includes('id-token-expired')) {
    return 'Your session has expired. Please log in again.';
  }

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Permission denied. Please verify that your account has the required access rights.';
  }

  if (lower.includes('network-request-failed') || lower.includes('failed to fetch')) {
    return 'Network connection error. Please check your internet connection and try again.';
  }

  if (lower.includes('popup-closed-by-user')) {
    return 'Authentication window was closed before completion. Please try again.';
  }

  // Fallback for short readable messages
  if (typeof error?.message === 'string' && error.message.length < 120 && !error.message.includes('Firebase:')) {
    return error.message;
  }

  return 'An error occurred during the authentication process. Please check your details and try again.';
}
