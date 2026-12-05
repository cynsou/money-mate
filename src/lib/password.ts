export const PASSWORD_MIN_LENGTH = 8;

export interface PasswordChecks {
  length: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  special: boolean;
}

export function passwordChecks(password: string): PasswordChecks {
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
}

/** Required policy: 8+ characters with uppercase, lowercase, and a number. */
export function passwordIsValid(password: string): boolean {
  const checks = passwordChecks(password);
  return checks.length && checks.uppercase && checks.lowercase && checks.number;
}

export type PasswordStrength = "Weak" | "Fair" | "Good" | "Strong";

export function passwordStrength(password: string): { label: PasswordStrength; score: 0 | 1 | 2 | 3 | 4 } {
  if (!password) return { label: "Weak", score: 0 };
  if (!passwordIsValid(password)) return { label: "Weak", score: 1 };

  const checks = passwordChecks(password);
  const score = (2 + (password.length >= 12 ? 1 : 0) + (checks.special ? 1 : 0)) as 2 | 3 | 4;
  return {
    score,
    label: score === 2 ? "Fair" : score === 3 ? "Good" : "Strong",
  };
}
