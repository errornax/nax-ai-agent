/**
 * Role-based access control.
 *
 * The seven initial roles are fixed. Permissions are the atoms that roles
 * are composed from — a check is always `role has permission`, never a
 * hard-coded role name comparison at the call site.
 */

export const ROLES = [
  "SUPER_ADMIN",
  "OPERATIONS_MANAGER",
  "FINANCE",
  "PURCHASING",
  "QUALITY_CONTROL",
  "DELIVERY",
  "READ_ONLY",
] as const;

export type Role = (typeof ROLES)[number];

/**
 * Every permission the system recognises.
 *
 * The eight listed in the milestone brief are the sensitive ones; the
 * remaining entries are the read/write permissions that the operational
 * roles need in order to be useful.
 */
export const PERMISSIONS = [
  // Sensitive permissions from the milestone brief
  "financial.view",
  "payment_instructions.edit",
  "bank_statements.import",
  "payments.approve",
  "purchases.approve",
  "deliveries.authorize",
  "ai_settings.change",
  "integrations.configure",

  // Supporting permissions
  "dashboard.view",
  "orders.view",
  "orders.create",
  "orders.update",
  "customers.view",
  "customers.manage",
  "products.view",
  "products.manage",
  "employees.view",
  "employees.manage",
  "supplier.view",
  "supplier.manage",
  "purchases.view",
  "purchases.execute",
  "deliveries.view",
  "deliveries.execute",
  "agents.view",
  "agents.manage",
  "audit.view",
  "settings.view",
  "settings.manage",
  "users.manage",
  "roles.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const READ_ONLY_BASE: Permission[] = [
  "dashboard.view",
  "orders.view",
  "customers.view",
  "products.view",
  "employees.view",
  "supplier.view",
  "purchases.view",
  "deliveries.view",
  "agents.view",
];

/** Permissions granted to each role. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // The first administrator has full authority.
  SUPER_ADMIN: PERMISSIONS,

  OPERATIONS_MANAGER: [
    ...READ_ONLY_BASE,
    "orders.create",
    "orders.update",
    "customers.manage",
    "products.manage",
    "supplier.manage",
    "audit.view",
    "settings.view",
  ],

  FINANCE: [
    ...READ_ONLY_BASE,
    "financial.view",
    "payment_instructions.edit",
    "bank_statements.import",
    "payments.approve",
    "audit.view",
    "settings.view",
  ],

  PURCHASING: [
    ...READ_ONLY_BASE,
    "purchases.approve",
    "purchases.execute",
    "supplier.manage",
    "audit.view",
    "settings.view",
  ],

  QUALITY_CONTROL: [
    ...READ_ONLY_BASE,
    "supplier.view",
    "audit.view",
    "settings.view",
  ],

  DELIVERY: [
    ...READ_ONLY_BASE,
    "deliveries.authorize",
    "deliveries.execute",
    "customers.manage",
    "audit.view",
    "settings.view",
  ],

  READ_ONLY: READ_ONLY_BASE,
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value);
}

export function permissionsForRole(role: string): readonly Permission[] {
  return isRole(role) ? ROLE_PERMISSIONS[role] : [];
}

export function roleHasPermission(role: string, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}

export function roleHasAnyPermission(role: string, permissions: readonly Permission[]): boolean {
  const granted = permissionsForRole(role);
  return permissions.some((permission) => granted.includes(permission));
}

export function roleHasAllPermissions(role: string, permissions: readonly Permission[]): boolean {
  const granted = permissionsForRole(role);
  return permissions.every((permission) => granted.includes(permission));
}

/** The permissions that only a SUPER_ADMIN may hold. */
export const SUPER_ADMIN_ONLY: readonly Permission[] = [
  "ai_settings.change",
  "integrations.configure",
  "users.manage",
  "roles.manage",
  "settings.manage",
];
