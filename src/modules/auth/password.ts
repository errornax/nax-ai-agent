/**
 * Password hashing.
 *
 * Passwords are hashed with bcrypt (cost 12). Plain-text passwords are never
 * stored, logged, or returned. Comparison is constant-time via bcrypt's own
 * implementation.
 */

import bcrypt from "bcryptjs";

/** Cost factor. 12 is a reasonable balance for an interactive admin login. */
export const BCRYPT_COST = 12;

/** Minimum acceptable password length for an administrator account. */
export const MIN_PASSWORD_LENGTH = 12;

/** Maximum accepted length — bcrypt silently truncates beyond 72 bytes. */
export const MAX_PASSWORD_LENGTH = 72;

export interface PasswordPolicyResult {
  ok: boolean;
  errors: string[];
}

/**
 * Validate a password against the administrator policy.
 * Deliberately does not require a specific character class — length is the
 * property that actually matters — but it does require a minimum length.
 */
export function checkPasswordPolicy(password: string): PasswordPolicyResult {
  const errors: string[] = [];

  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push(`Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`);
  }

  if (/\s$/.test(password) || /^\s/.test(password)) {
    errors.push("Password must not start or end with whitespace.");
  }

  return { ok: errors.length === 0, errors };
}

/** Hash a plain-text password for storage. */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

/**
 * Verify a plain-text password against a stored hash.
 * Returns false for malformed hashes rather than throwing.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

/**
 * A dummy hash used to equalise timing when a login is attempted for an
 * email that does not exist. Without this, "unknown email" responses are
 * measurably faster than "wrong password" ones, which leaks account
 * existence.
 */
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO1KjM5XhL8jO3Aq5NqzH1pQ0m7y9t2u";

export async function fakePasswordCompare(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_HASH);
}

/**
 * Generate a cryptographically random password for the initial administrator
 * setup. The password is shown to the operator exactly once.
 */
export function generateStrongPassword(length = 24): string {
  // Excludes characters that are easy to confuse when transcribed.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  const bytes = new Uint8Array(length);

  crypto.getRandomValues(bytes);

  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }

  return out;
}
