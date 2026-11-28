import { describe, it, expect } from "vitest";
import {
  checkPasswordPolicy,
  verifyPassword,
  hashPassword,
  generateStrongPassword,
  MIN_PASSWORD_LENGTH,
} from "@/modules/auth/password";
import {
  permissionsForRole,
  roleHasPermission,
  roleHasAllPermissions,
  ROLES,
  PERMISSIONS,
  type Role,
} from "@/modules/auth/permissions";

describe("password policy", () => {
  it("accepts a sufficiently long password", () => {
    const result = checkPasswordPolicy("a-long-enough-password");
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects a password that is too short", () => {
    const result = checkPasswordPolicy("short");
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain(String(MIN_PASSWORD_LENGTH));
  });

  it("rejects leading or trailing whitespace", () => {
    expect(checkPasswordPolicy("  a-valid-password").ok).toBe(false);
    expect(checkPasswordPolicy("a-valid-password  ").ok).toBe(false);
  });

  it("rejects a password longer than bcrypt's 72-byte limit", () => {
    const result = checkPasswordPolicy("x".repeat(100));
    expect(result.ok).toBe(false);
  });
});

describe("password hashing", () => {
  it("hashes a password and never stores it in plain text", async () => {
    const password = "correct-horse-battery-staple";
    const hash = await hashPassword(password);

    expect(hash).not.toBe(password);
    expect(hash).not.toContain(password);
    expect(hash.startsWith("$2")).toBe(true);
  });

  it("verifies the correct password", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    await expect(verifyPassword("correct-horse-battery-staple", hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    await expect(verifyPassword("wrong-password-entirely", hash)).resolves.toBe(false);
  });

  it("returns false rather than throwing on a malformed hash", async () => {
    await expect(verifyPassword("anything", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("anything", "")).resolves.toBe(false);
  });

  it("generates distinct strong passwords", () => {
    const first = generateStrongPassword();
    const second = generateStrongPassword();

    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(20);
    expect(checkPasswordPolicy(first).ok).toBe(true);
  });
});

describe("role-based access control", () => {
  it("gives the SUPER_ADMIN every permission", () => {
    const granted = permissionsForRole("SUPER_ADMIN");
    expect(granted.length).toBe(PERMISSIONS.length);
  });

  it("withholds sensitive permissions from READ_ONLY", () => {
    expect(roleHasPermission("READ_ONLY", "financial.view")).toBe(false);
    expect(roleHasPermission("READ_ONLY", "payments.approve")).toBe(false);
    expect(roleHasPermission("READ_ONLY", "purchases.approve")).toBe(false);
    expect(roleHasPermission("READ_ONLY", "deliveries.authorize")).toBe(false);
    expect(roleHasPermission("READ_ONLY", "integrations.configure")).toBe(false);
    expect(roleHasPermission("READ_ONLY", "ai_settings.change")).toBe(false);
  });

  it("grants financial permissions to FINANCE", () => {
    expect(roleHasPermission("FINANCE", "financial.view")).toBe(true);
    expect(roleHasPermission("FINANCE", "payments.approve")).toBe(true);
    expect(roleHasPermission("FINANCE", "bank_statements.import")).toBe(true);
    expect(roleHasPermission("FINANCE", "payment_instructions.edit")).toBe(true);
  });

  it("does not grant financial permissions to PURCHASING", () => {
    expect(roleHasPermission("PURCHASING", "financial.view")).toBe(false);
    expect(roleHasPermission("PURCHASING", "payments.approve")).toBe(false);
  });

  it("grants purchase approval to PURCHASING but not to DELIVERY", () => {
    expect(roleHasPermission("PURCHASING", "purchases.approve")).toBe(true);
    expect(roleHasPermission("DELIVERY", "purchases.approve")).toBe(false);
  });

  it("grants delivery authorisation to DELIVERY but not to PURCHASING", () => {
    expect(roleHasPermission("DELIVERY", "deliveries.authorize")).toBe(true);
    expect(roleHasPermission("PURCHASING", "deliveries.authorize")).toBe(false);
  });

  it("requires all permissions when checking them as a set", () => {
    expect(
      roleHasAllPermissions("SUPER_ADMIN", ["financial.view", "purchases.approve"]),
    ).toBe(true);
    expect(
      roleHasAllPermissions("FINANCE", ["financial.view", "purchases.approve"]),
    ).toBe(false);
  });

  it("grants no permissions to an unknown role", () => {
    expect(permissionsForRole("NOT_A_ROLE")).toEqual([]);
    expect(roleHasPermission("NOT_A_ROLE", "dashboard.view")).toBe(false);
  });

  it("defines every role with at least the read-only permissions", () => {
    for (const role of ROLES as readonly Role[]) {
      expect(permissionsForRole(role).length).toBeGreaterThan(0);
      expect(roleHasPermission(role, "dashboard.view")).toBe(true);
    }
  });
});
