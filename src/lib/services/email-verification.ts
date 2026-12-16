/**
 * Email verification OTP service.
 *
 * Generates, stores, and verifies one-time passcodes for customer email verification.
 * Codes are hashed with HMAC-SHA256 using a server-side secret before storage.
 * Plaintext codes are never persisted.
 */

import { randomBytes, timingSafeEqual, createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { integrations } from "@/config";

export const OTP_LENGTH = 6;
export const OTP_EXPIRY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export class OTPError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OTPError";
  }
}

export interface OTPVerificationResult {
  verified: boolean;
  expired?: boolean;
  maxAttemptsExceeded?: boolean;
  invalidCode?: boolean;
}

/**
 * Generate a secure random OTP.
 */
export function generateOTP(): string {
  const bytes = randomBytes(OTP_LENGTH);
  let otp = "";
  for (let i = 0; i < OTP_LENGTH; i++) {
    otp += (bytes[i] % 10).toString();
  }
  return otp;
}

/**
 * Get the HMAC secret for OTP hashing.
 * The secret MUST be provided via OTP_HMAC_SECRET environment variable.
 * No fallback to SHA-256 is allowed — the secret is mandatory.
 * Must be a valid hex string of at least 64 characters (32 bytes).
 */
function getHmacSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error(
      "OTP_HMAC_SECRET environment variable is required but not configured. " +
      "Set it to a secure random string (at least 32 bytes, 64 hex characters) in your environment."
    );
  }
  const trimmed = secret.trim();
  // Validate hex format: only 0-9, a-f, A-F
  if (!/^[0-9a-fA-F]+$/.test(trimmed)) {
    throw new Error(
      "OTP_HMAC_SECRET must be a valid hexadecimal string (0-9, a-f, A-F only)."
    );
  }
  if (trimmed.length < 64) {
    throw new Error(
      "OTP_HMAC_SECRET must be at least 64 hex characters (32 bytes)."
    );
  }
  return trimmed;
}

/**
 * Hash an OTP using HMAC-SHA256 with a server-side secret.
 * The secret is never stored in the database and never logged.
 */
function hashOTP(otp: string): string {
  const secret = getHmacSecret();
  return createHmac("sha256", secret).update(otp).digest("hex");
}

/**
 * Constant-time comparison for OTP verification.
 */
function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) {
    timingSafeEqual(bufferA, bufferA);
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}

/**
 * Send (or resend) an OTP to an email address.
 * Invalidates any existing unverified OTP for the same email.
 * Returns the plaintext OTP (for email sending) and the verification record.
 */
export async function sendOTP(
  email: string,
  context: "checkout" = "checkout"
): Promise<{ otp: string; expiresAt: Date }> {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);
  const otp = generateOTP();
  const codeHash = hashOTP(otp);

  // Upsert: invalidate any existing OTP for this email, create new one
  const verification = await prisma.emailVerification.upsert({
    where: { email: normalizedEmail },
    update: {
      codeHash,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
      verifiedAt: null,
      updatedAt: now,
    },
    create: {
      email: normalizedEmail,
      codeHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    },
  });

  logger.info("OTP sent for email verification", {
    email: normalizedEmail,
    context,
    expiresAt: verification.expiresAt.toISOString(),
  });

  return { otp, expiresAt: verification.expiresAt };
}

/**
 * Verify an OTP for an email address.
 * Returns verification result and marks the OTP as verified on success.
 */
export async function verifyOTP(
  email: string,
  submittedOTP: string
): Promise<OTPVerificationResult> {
  const normalizedEmail = email.toLowerCase().trim();

  const verification = await prisma.emailVerification.findUnique({
    where: { email: normalizedEmail },
  });

  if (!verification) {
    return { verified: false, invalidCode: true };
  }

  // Check if already verified
  if (verification.verifiedAt) {
    return { verified: false, invalidCode: true }; // Already used
  }

  // Check expiry
  if (new Date() > verification.expiresAt) {
    return { verified: false, expired: true };
  }

  // Check max attempts
  if (verification.attempts >= verification.maxAttempts) {
    return { verified: false, maxAttemptsExceeded: true };
  }

  // Verify the code
  const submittedHash = hashOTP(submittedOTP);
  if (!safeCompare(submittedHash, verification.codeHash)) {
    // Increment attempts
    await prisma.emailVerification.update({
      where: { email: normalizedEmail },
      data: { attempts: { increment: 1 } },
    });
    return { verified: false, invalidCode: true };
  }

  // Success: mark as verified
  await prisma.emailVerification.update({
    where: { email: normalizedEmail },
    data: {
      verifiedAt: new Date(),
      updatedAt: new Date(),
    },
  });

  logger.info("Email verified via OTP", { email: normalizedEmail });
  return { verified: true };
}

/**
 * Check if an email has a valid, unverified OTP pending.
 */
export async function hasPendingOTP(email: string): Promise<boolean> {
  const normalizedEmail = email.toLowerCase().trim();
  const verification = await prisma.emailVerification.findUnique({
    where: { email: normalizedEmail },
  });
  if (!verification) return false;
  if (verification.verifiedAt) return false;
  if (new Date() > verification.expiresAt) return false;
  return true;
}

/**
 * Resend OTP for an email (respects cooldown).
 */
export async function resendOTP(
  email: string,
  context: "checkout" = "checkout"
): Promise<{ otp: string; expiresAt: Date; cooldownRemaining?: number }> {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();

  const existing = await prisma.emailVerification.findUnique({
    where: { email: normalizedEmail },
  });

  if (existing && !existing.verifiedAt && new Date() < existing.expiresAt) {
    // Check resend cooldown: only allow resend if 60 seconds have passed since creation/update
    const timeSinceUpdate = now.getTime() - existing.updatedAt.getTime();
    if (timeSinceUpdate < OTP_RESEND_COOLDOWN_SECONDS * 1000) {
      const cooldownRemaining = Math.ceil((OTP_RESEND_COOLDOWN_SECONDS * 1000 - timeSinceUpdate) / 1000);
      return { otp: "", expiresAt: existing.expiresAt, cooldownRemaining };
    }
  }

  return sendOTP(normalizedEmail, "checkout");
}

/**
 * Clean up expired OTPs (can be called periodically).
 */
export async function cleanupExpiredOTPs(): Promise<number> {
  const result = await prisma.emailVerification.deleteMany({
    where: {
      expiresAt: { lt: new Date() },
      verifiedAt: null,
    },
  });
  return result.count;
}

/**
 * Invalidate OTP for an email (e.g., when email changes during checkout).
 */
export async function invalidateOTP(email: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim();
  await prisma.emailVerification.deleteMany({
    where: { email: normalizedEmail },
  });
}