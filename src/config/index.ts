/**
 * Runtime configuration.
 *
 * Every external integration is declared here with an explicit "not
 * configured" state, so the application can start and run without credentials
 * while making it obvious what is missing (absolute rule: never hard-code
 * secrets, never fabricate integration behaviour).
 */

export interface IntegrationConfig {
  /** Whether real credentials are present. */
  configured: boolean;
  /** Human-readable note shown in the admin settings screen. */
  description: string;
  /** Environment variables that must be supplied. */
  requiredEnv: string[];
}

function integration(
  description: string,
  requiredEnv: string[],
  env: NodeJS.ProcessEnv = process.env,
): IntegrationConfig {
  const configured = requiredEnv.every((key) => {
    const value = env[key];
    return typeof value === "string" && value.trim().length > 0;
  });
  return { configured, description, requiredEnv };
}

export const appConfig = {
  companyName: "NAX AI AGENT COMPANY",
  localUrl: "http://localhost:3000",
  administratorEmail: "n.wwe5566@gmail.com",
  defaultLocale: "en" as const,
  supportedLocales: ["en", "ar"] as const,
  defaultCurrency: "SAR",
} as const;

export const integrations = {
  urpay: integration(
    "urpay payment gateway — required for customer payment initiation and verification.",
    ["URPAY_API_KEY", "URPAY_MERCHANT_ID"],
  ),
  alRajhi: integration(
    "Al Rajhi payment gateway — required for customer payment initiation and verification.",
    ["ALRAJHI_API_KEY", "ALRAJHI_MERCHANT_ID"],
  ),
  supplier: integration(
    "Supplier storefront automation for product verification, purchase and activation code retrieval.",
    ["SUPPLIER_API_KEY"],
  ),
  email: integration(
    "Outbound email delivery for customer notification after an authorised delivery.",
    ["EMAIL_API_KEY", "EMAIL_FROM"],
  ),
  otp: integration(
    "Email OTP verification — HMAC secret for securing OTP hashes.",
    ["OTP_HMAC_SECRET"],
  ),
  alipay: integration(
    "Alipay Global (Antom) merchant API for supplier payment. Requires merchant onboarding and a signed commercial agreement.",
    ["ALIPAY_MERCHANT_ACCOUNT_ID", "ALIPAY_PRIVATE_KEY", "ALIPAY_PLATFORM_PUBLIC_KEY"],
  ),
} as const;

export type IntegrationName = keyof typeof integrations;

/** A summary of which integrations are ready, for the health endpoint. */
export function integrationStatus(): Record<IntegrationName, boolean> {
  return {
    urpay: integrations.urpay.configured,
    alRajhi: integrations.alRajhi.configured,
    supplier: integrations.supplier.configured,
    email: integrations.email.configured,
    otp: integrations.otp.configured,
    alipay: integrations.alipay.configured,
  };
}
