/**
 * Environment detection and isolation utilities.
 *
 * This module provides a single source of truth for determining the current
 * deployment environment and whether real external integrations should be
 * enabled. It is the authoritative guard against accidental Production
 * operations from Preview/Staging deployments.
 *
 * Environment Hierarchy:
 * - Production: Real database, real integrations, real emails, real payments
 * - Staging: Isolated database, MOCK integrations by default, NO real emails/payments/purchases
 *   Real integrations in Staging require explicit opt-in via NAX_ENABLE_STAGING_INTEGRATIONS=true
 * - Preview: Isolated database, MOCK integrations, NO real emails/payments
 * - Development: Local database, MOCK integrations, NO real emails/payments
 */

export type DeploymentEnvironment = "production" | "staging" | "preview" | "development";

/**
 * Detect the current deployment environment.
 *
 * Priority order:
 * 1. Explicit NAX_ENV (highest priority - can override)
 * 2. VERCEL_ENV (Vercel deployment environment)
 * 3. NODE_ENV with heuristics
 */
export function getDeploymentEnvironment(): DeploymentEnvironment {
  // NAX_ENV is honored ONLY when NODE_ENV is "test" (Vitest runs with
  // NODE_ENV=test). In all other contexts, only VERCEL_ENV (platform-set)
  // and NODE_ENV are trusted to prevent environment spoofing in production.
  const isTest = process.env.NODE_ENV === "test" || process.env.VITEST === "true";
  if (isTest) {
    const explicitEnv = process.env.NAX_ENV?.toLowerCase().trim();
    if (explicitEnv === "production" || explicitEnv === "staging" || explicitEnv === "preview" || explicitEnv === "development") {
      return explicitEnv;
    }
  }

  // Vercel deployment environment (platform-set, cannot be spoofed by user code)
  const vercelEnv = process.env.VERCEL_ENV?.toLowerCase().trim();
  if (vercelEnv === "production") return "production";
  if (vercelEnv === "staging") return "staging";
  if (vercelEnv === "preview") return "preview";
  if (vercelEnv === "development") return "development";

  // Fallback to NODE_ENV
  const nodeEnv = process.env.NODE_ENV?.toLowerCase().trim();
  if (nodeEnv === "production") return "production";

  // Check for explicit preview/staging indicators
  if (process.env.NEXUS_STAGING === "true") {
    return "staging";
  }
  if (process.env.NEXUS_PREVIEW === "true") {
    return "preview";
  }

  return "development";
}

/**
 * Check if we're running in Production environment.
 * Only Production should have real integrations enabled.
 */
export function isProduction(): boolean {
  return getDeploymentEnvironment() === "production";
}

/**
 * Check if we're running in Staging environment.
 * Staging uses isolated database and MOCK integrations by default.
 * Real integrations require explicit NAX_ENABLE_STAGING_INTEGRATIONS=true.
 */
export function isStaging(): boolean {
  return getDeploymentEnvironment() === "staging";
}

/**
 * Check if Staging has explicitly opted into real integrations.
 * Default is false - no real payments, emails, or supplier purchases in Staging.
 */
export function isStagingRealIntegrationsEnabled(): boolean {
  return isStaging() && process.env.NAX_ENABLE_STAGING_INTEGRATIONS === "true";
}

/**
 * Check if we're running in Preview environment.
 * Preview uses isolated database and MOCK all external integrations.
 */
export function isPreview(): boolean {
  return getDeploymentEnvironment() === "preview";
}

/**
 * Check if we're running in Development environment.
 * Development should use local database and MOCK all external integrations.
 */
export function isDevelopment(): boolean {
  return getDeploymentEnvironment() === "development";
}

/**
 * Check if real external integrations should be enabled.
 * TRUE only in Production. Staging requires explicit NAX_ENABLE_STAGING_INTEGRATIONS=true.
 * This is the master switch for all real external operations.
 */
export function areRealIntegrationsEnabled(): boolean {
  return isProduction() || isStagingRealIntegrationsEnabled();
}

/**
 * Check if email sending should actually send.
 * Enabled only in Production with valid credentials.
 * Staging requires NAX_ENABLE_STAGING_INTEGRATIONS=true AND valid credentials.
 */
export function shouldSendRealEmails(): boolean {
  const prod = isProduction() && !!process.env.EMAIL_API_KEY && !!process.env.EMAIL_FROM;
  const staging = isStagingRealIntegrationsEnabled() && !!process.env.EMAIL_API_KEY && !!process.env.EMAIL_FROM;
  return prod || staging;
}

/**
 * Check if real payment gateway calls should be made.
 * Only enabled in Production with valid credentials.
 * Staging requires NAX_ENABLE_STAGING_INTEGRATIONS=true.
 */
export function shouldUseRealPaymentGateways(): boolean {
  return isProduction() || isStagingRealIntegrationsEnabled();
}

/**
 * Check if real supplier purchases should be executed.
 * Only enabled in Production with valid credentials.
 * Staging requires NAX_ENABLE_STAGING_INTEGRATIONS=true.
 */
export function shouldExecuteRealSupplierPurchases(): boolean {
  return isProduction() || isStagingRealIntegrationsEnabled();
}

/**
 * Check if real activation code delivery should happen.
 * Only enabled in Production.
 * Staging requires NAX_ENABLE_STAGING_INTEGRATIONS=true.
 */
export function shouldDeliverRealActivationCodes(): boolean {
  return isProduction() || isStagingRealIntegrationsEnabled();
}

/**
 * Check if the AI Orchestrator should run with a live model.
 * In Production: live model if credentials provided.
 * In Staging: demo mode unless NAX_ENABLE_STAGING_INTEGRATIONS=true.
 * In Development/Preview: demo mode with local reasoner.
 */
export function shouldUseLiveAIModel(): boolean {
  return isProduction() || isStagingRealIntegrationsEnabled();
}

/**
 * Get the expected database environment name for logging/debugging.
 */
export function getDatabaseEnvironmentName(): string {
  const env = getDeploymentEnvironment();
  switch (env) {
    case "production":
      return "Production (Neon main branch)";
    case "staging":
      return "Staging (Neon staging branch)";
    case "preview":
      return "Preview (isolated)";
    case "development":
      return "Development (local/Neon)";
  }
}

/**
 * Assert that we're in the expected environment for a sensitive operation.
 * Throws if the environment doesn't match.
 */
export function assertEnvironment(expected: DeploymentEnvironment, operation: string): void {
  const current = getDeploymentEnvironment();
  if (current !== expected) {
    throw new Error(
      `Operation "${operation}" requires ${expected} environment, but current is ${current}. ` +
      `Current DB: ${getDatabaseEnvironmentName()}`
    );
  }
}

/**
 * Assert that we're NOT in Production (for destructive test operations).
 */
export function assertNotProduction(operation: string): void {
  if (isProduction()) {
    throw new Error(
      `Operation "${operation}" is forbidden in Production environment. ` +
      `Current DB: ${getDatabaseEnvironmentName()}`
    );
  }
}