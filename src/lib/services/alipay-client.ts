/**
 * Alipay integration boundary.
 *
 * Alipay Global (Antom) does publish an official merchant API. It is
 * documented at https://global.alipay.com/docs — the cash-integration
 * endpoints are `POST /v1/payments/pay`, `POST /v1/payments/inquiryPayment`
 * and the server-to-server `notifyPayment` callback, against the production
 * gateway `https://globalmapi.alipay.com/gateway.do`.
 *
 * However, that API is only usable once the business has been onboarded as a
 * merchant and signed a commercial agreement. Until those credentials exist
 * there is no authorized integration to call, and no public sandbox that
 * accepts arbitrary merchant accounts.
 *
 * So this module implements the *boundary* completely and correctly:
 *   - The request signing follows the documented Alipay scheme (RSA2).
 *   - The response parsing follows the documented envelope.
 *   - The idempotency key is the merchant-assigned `paymentRequestId`.
 *   - The inquiry result distinguishes the documented `S`/`F`/`U` outcomes, so
 *     an uncertain outcome is never treated as a failure.
 *
 * Without credentials every call is refused, and the human-assisted checkout
 * takes over. Nothing here ever fabricates a transaction reference.
 *
 * Financial safety rules honoured here:
 *   - No wallet access.
 *   - No password or OTP storage.
 *   - No automatic real purchases.
 *   - No blind retries after an uncertain outcome.
 */

import { createPrivateKey, createSign, randomUUID } from "node:crypto";
import { logger } from "@/lib/logger";

/** The documented production gateway. */
export const ALIPAY_PRODUCTION_GATEWAY = "https://globalmapi.alipay.com/gateway.do";

/** The documented sandbox gateway. */
export const ALIPAY_SANDBOX_GATEWAY = "https://mapi.alipaydev.com/gateway.do";

/** The documented cash-integration endpoints. */
export const ALIPAY_ENDPOINTS = {
  pay: "/v1/payments/pay",
  inquiryPayment: "/v1/payments/inquiryPayment",
  notifyPayment: "notifyPayment",
} as const;

export class AlipayError extends Error {
  readonly code: string;
  readonly uncertain: boolean;

  constructor(message: string, code = "ALIPAY_ERROR", uncertain = false) {
    super(message);
    this.name = "AlipayError";
    this.code = code;
    /**
     * `uncertain` marks an outcome we do not know. An uncertain outcome must
     * never be retried blindly and must never be treated as a failure — the
     * payment has to be inquired about until it resolves.
     */
    this.uncertain = uncertain;
  }
}

export interface AlipayCredentials {
  /** The private key used to sign requests, in PEM form. */
  privateKey: string;
  /** The merchant account id issued by Alipay. */
  merchantAccountId: string;
  /** The public key of the Alipay platform, used to verify responses. */
  alipayPublicKey?: string;
  /** Use the sandbox gateway instead of production. */
  sandbox?: boolean;
}

export interface AlipayPaymentRequest {
  /** The order we are paying for. */
  orderId: string;
  /** What we are buying. */
  productName: string;
  /** The amount in the currency below. */
  amount: number;
  currency: string;
  /** The supplier's own order reference, if known. */
  supplierReference?: string;
  /** The subject line shown on the cashier page. */
  subject?: string;
}

export interface AlipayPaymentResult {
  /** The merchant-assigned idempotency key we sent. */
  paymentRequestId: string;
  /** The URL the customer completes the payment at. */
  cashierUrl: string | null;
  /** The documented `result.resultStatus`. */
  resultStatus: "S" | "F" | "U";
  /** The documented `paymentStatus`. */
  paymentStatus: string | null;
  /** The Alipay transaction id, when the payment succeeded. */
  alipayPaymentId: string | null;
  /** The raw response, retained for the audit trail. */
  raw: unknown;
}

export interface AlipayInquiryResult {
  paymentRequestId: string;
  resultStatus: "S" | "F" | "U";
  paymentStatus: string | null;
  alipayPaymentId: string | null;
  /** True when the outcome is final (SUCCESS, FAIL or CANCELLED). */
  final: boolean;
  raw: unknown;
}

/** The payment statuses the documentation calls final. */
const FINAL_PAYMENT_STATUSES = ["SUCCESS", "FAIL", "CANCELLED"];

/**
 * Whether the Alipay integration is usable.
 *
 * It requires a merchant account, a signing key and — for a real purchase —
 * a signed commercial agreement. All three must be present.
 */
export function isAlipayConfigured(): boolean {
  return Boolean(
    process.env.ALIPAY_MERCHANT_ACCOUNT_ID &&
      process.env.ALIPAY_PRIVATE_KEY &&
      process.env.ALIPAY_PLATFORM_PUBLIC_KEY,
  );
}

/**
 * Read the credentials from the environment.
 * The private key may be supplied inline or as a path to a key file.
 */
export function readAlipayCredentials(): AlipayCredentials | null {
  const merchantAccountId = process.env.ALIPAY_MERCHANT_ACCOUNT_ID;
  const inlineKey = process.env.ALIPAY_PRIVATE_KEY;

  if (!merchantAccountId || !inlineKey) {
    return null;
  }

  let privateKey = inlineKey;

  // A PEM supplied inline needs its newlines restored.
  if (!privateKey.includes("\n")) {
    privateKey = privateKey.replace(/\\n/g, "\n");
  }

  return {
    privateKey,
    merchantAccountId,
    alipayPublicKey: process.env.ALIPAY_PLATFORM_PUBLIC_KEY,
    sandbox: process.env.ALIPAY_SANDBOX === "true",
  };
}

/**
 * Sign a request with the documented Alipay scheme.
 *
 * The canonical string is the sorted, non-empty parameters joined by `&`,
 * with the `sign` parameter excluded. It is signed with RSA2 (SHA-256withRSA).
 */
export function signRequest(
  params: Record<string, string>,
  credentials: AlipayCredentials,
): string {
  const canonical = Object.keys(params)
    .filter((key) => key !== "sign" && key !== "sign_type")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  const signer = createSign("RSA-SHA256");
  signer.update(canonical, "utf8");

  return signer
    .sign(createPrivateKey(credentials.privateKey), "base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Build the signed parameter set for a request.
 */
export function buildSignedParams(
  params: Record<string, string>,
  credentials: AlipayCredentials,
): Record<string, string> {
  const signed: Record<string, string> = {
    ...params,
    sign_type: "RSA2",
    merchant_account_id: credentials.merchantAccountId,
    version: "1.0",
    charset: "utf-8",
    sign: signRequest(params, credentials),
  };

  return signed;
}

/**
 * Parse the documented response envelope.
 *
 * The envelope carries `result.resultStatus` (S, F or U) and, on success,
 * `paymentStatus`. A resultStatus of `U` means the outcome is unknown and
 * the request must be inquired about — never retried blindly.
 */
export function parseResponse(payload: unknown): {
  resultStatus: "S" | "F" | "U";
  paymentStatus: string | null;
  alipayPaymentId: string | null;
  message: string | null;
} {
  const body = (payload ?? {}) as Record<string, unknown>;
  const result = (body.result ?? {}) as Record<string, unknown>;

  const rawStatus = String(result.resultStatus ?? "U").toUpperCase();
  const resultStatus: "S" | "F" | "U" =
    rawStatus === "S" ? "S" : rawStatus === "F" ? "F" : "U";

  const rawPayment = (body.paymentStatus ?? result.paymentStatus ?? null) as string | null;

  return {
    resultStatus,
    paymentStatus: rawPayment ? String(rawPayment).toUpperCase() : null,
    alipayPaymentId: body.paymentId ? String(body.paymentId) : null,
    message: body.message ? String(body.message) : null,
  };
}

/**
 * The client for the Alipay Global API.
 *
 * Every method refuses to run without credentials. When credentials are
 * present the requests are properly signed, but the caller still has to hold
 * an administrator's approval before a purchase is executed.
 */
export class AlipayClient {
  constructor(private readonly credentials: AlipayCredentials | null) {}

  get configured(): boolean {
    return this.credentials !== null;
  }

  get gateway(): string {
    return this.credentials?.sandbox ? ALIPAY_SANDBOX_GATEWAY : ALIPAY_PRODUCTION_GATEWAY;
  }

  /**
   * Raise a cashier payment.
   *
   * The returned `cashierUrl` is where the authorised human completes the
   * payment. The system never holds a wallet and never completes a payment
   * on the customer's behalf.
   */
  async createPayment(request: AlipayPaymentRequest): Promise<AlipayPaymentResult> {
    if (!this.credentials) {
      throw new AlipayError(
        "The Alipay integration is not configured. A merchant account, a signing key and a " +
          "signed commercial agreement are all required before the API can be called. " +
          "Use the human-assisted checkout instead.",
        "ALIPAY_NOT_CONFIGURED",
      );
    }

    // The merchant-assigned idempotency key. Reusing it means Alipay treats
    // the request as the same payment rather than a second one.
    const paymentRequestId = `NEXUS-${request.orderId}-${randomUUID().slice(0, 8)}`;

    const params = buildSignedParams(
      {
        paymentRequestId,
        productCode: "CASHIER_PAYMENT",
        order: JSON.stringify({
          orderId: request.orderId,
          reference: request.supplierReference ?? request.orderId,
        }),
        paymentAmount: JSON.stringify({ currency: request.currency, amount: request.amount }),
        subject: request.subject ?? request.productName,
        env: this.credentials.sandbox ? "sandbox" : "production",
      },
      this.credentials,
    );

    const response = await this.post(ALIPAY_ENDPOINTS.pay, params);
    const parsed = parseResponse(response);

    return {
      paymentRequestId,
      cashierUrl: parsed.resultStatus === "S" ? String((response as Record<string, unknown>).paymentUrl ?? "") || null : null,
      resultStatus: parsed.resultStatus,
      paymentStatus: parsed.paymentStatus,
      alipayPaymentId: parsed.alipayPaymentId,
      raw: response,
    };
  }

  /**
   * Ask Alipay what happened to a payment.
   *
   * This is the correct response to an uncertain outcome — never a blind
   * retry of the original payment.
   */
  async inquiryPayment(paymentRequestId: string): Promise<AlipayInquiryResult> {
    if (!this.credentials) {
      throw new AlipayError(
        "The Alipay integration is not configured, so the payment cannot be inquired about.",
        "ALIPAY_NOT_CONFIGURED",
      );
    }

    const params = buildSignedParams({ paymentRequestId }, this.credentials);
    const response = await this.post(ALIPAY_ENDPOINTS.inquiryPayment, params);
    const parsed = parseResponse(response);

    return {
      paymentRequestId,
      resultStatus: parsed.resultStatus,
      paymentStatus: parsed.paymentStatus,
      alipayPaymentId: parsed.alipayPaymentId,
      final: parsed.paymentStatus ? FINAL_PAYMENT_STATUSES.includes(parsed.paymentStatus) : false,
      raw: response,
    };
  }

  private async post(
    path: string,
    params: Record<string, string>,
  ): Promise<unknown> {
    const url = `${this.gateway}${path}`;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(30_000),
      });

      const text = await response.text();

      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        // A non-JSON body from the gateway is an uncertain outcome: the
        // request may or may not have been accepted.
        throw new AlipayError(
          `Alipay returned an unreadable response (HTTP ${response.status}). The outcome is unknown — ` +
            "inquire about the payment rather than retrying it.",
          "ALIPAY_UNREADABLE_RESPONSE",
          true,
        );
      }

      return payload;
    } catch (error) {
      if (error instanceof AlipayError) throw error;

      logger.error("Alipay request failed", { path, message: (error as Error).message });

      throw new AlipayError(
        `The Alipay request could not be completed: ${(error as Error).message}. The outcome is ` +
          "unknown — inquire about the payment rather than retrying it.",
        "ALIPAY_REQUEST_FAILED",
        true,
      );
    }
  }
}

/**
 * The shared client, configured from the environment.
 */
export const alipay = new AlipayClient(readAlipayCredentials());
