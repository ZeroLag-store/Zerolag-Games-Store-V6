/**
 * Production password strength and requirement validation utilities.
 */

export interface PasswordValidation {
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
  score: number; // 0 to 4
  strengthLabel: 'Too Weak' | 'Weak' | 'Medium' | 'Strong' | 'Very Strong';
  strengthColor: string;
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordValidation {
  const pwd = password || '';
  
  const hasMinLength = pwd.length >= 8;
  const hasUppercase = /[A-Z]/.test(pwd);
  const hasLowercase = /[a-z]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  const hasSpecialChar = /[^A-Za-z0-9]/.test(pwd);

  let score = 0;
  if (pwd.length >= 8) score++;
  if (hasUppercase && hasLowercase) score++;
  if (hasNumber) score++;
  if (hasSpecialChar) score++;
  if (pwd.length >= 12 && score >= 3) score = 4;

  let strengthLabel: PasswordValidation['strengthLabel'] = 'Too Weak';
  let strengthColor = 'bg-red-500';

  switch (score) {
    case 0:
    case 1:
      strengthLabel = 'Weak';
      strengthColor = 'bg-red-500';
      break;
    case 2:
      strengthLabel = 'Medium';
      strengthColor = 'bg-yellow-500';
      break;
    case 3:
      strengthLabel = 'Strong';
      strengthColor = 'bg-cyan-400';
      break;
    case 4:
      strengthLabel = 'Very Strong';
      strengthColor = 'bg-emerald-400';
      break;
  }

  // Minimum criteria: at least 8 chars + at least 1 number or special char + mixed case or length
  const isValid = hasMinLength && (hasNumber || hasSpecialChar) && (hasUppercase || hasLowercase);

  return {
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecialChar,
    score,
    strengthLabel,
    strengthColor,
    isValid
  };
}
