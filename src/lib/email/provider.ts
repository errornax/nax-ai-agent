/**
 * Outbound email providers.
 *
 * The application builds a message, then asks a provider to accept it.
 * Resend is the proposed provider. Without an API key and a from address
 * the provider stays disabled, and no network call is made.
 */

import { shouldSendRealEmails, isProduction } from "@/lib/environment";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Stable for one order event, so a retry does not create a second message. */
  idempotencyKey: string;
}

export class EmailProviderError extends Error {
  readonly httpStatus: number | null;
  readonly outcome: "rejected" | "uncertain";

  constructor(message: string, httpStatus: number | null, outcome: "rejected" | "uncertain") {
    super(message);
    this.name = "EmailProviderError";
    this.httpStatus = httpStatus;
    this.outcome = outcome;
  }
}

export interface EmailSendResult {
  messageId: string;
}

export interface EmailProvider {
  readonly name: "resend";
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export type EmailProviderResolution =
  | { enabled: false; reason: string }
  | { enabled: true; provider: EmailProvider };

const DISABLED = "Email delivery is disabled.";

/**
 * Choose the provider from the process environment.
 *
 * An empty key, an empty sender, or a provider other than Resend keeps
 * delivery disabled. This function does not invent credentials.
 *
 * IMPORTANT: Even with valid credentials, emails are ONLY sent in Production.
 * Preview/Development environments always return disabled regardless of credentials.
 */
export function resolveEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProviderResolution {
  // Hard guard: Never send real emails outside Production
  if (!isProduction()) {
    return { enabled: false, reason: "Email delivery is only enabled in Production environment." };
  }

  const apiKey = env.EMAIL_API_KEY?.trim() ?? "";
  const from = env.EMAIL_FROM?.trim() ?? "";
  const named = env.EMAIL_PROVIDER?.trim().toLowerCase() ?? "";

  if (!apiKey || !from) return { enabled: false, reason: DISABLED };
  if (named && named !== "resend") {
    return { enabled: false, reason: "The configured email provider is not connected." };
  }

  return { enabled: true, provider: createResendProvider({ apiKey, from }) };
}

export function createResendProvider(options: {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
}): EmailProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    name: "resend",
    async send(message) {
      if (!options.apiKey.trim() || !options.from.trim()) {
        throw new EmailProviderError("Email delivery is disabled.", null, "rejected");
      }
      let response: Response;
      try {
        response = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: options.from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
          }),
        });
      } catch {
        throw new EmailProviderError(
          "The email provider did not return a response.",
          null,
          "uncertain",
        );
      }
      if (!response.ok) {
        const outcome = response.status >= 500 || response.status === 408 ? "uncertain" : "rejected";
        throw new EmailProviderError(
          `The email provider rejected the message (HTTP ${response.status}).`,
          response.status,
          outcome,
        );
      }
      const payload = (await response.json()) as { id?: unknown };
      return { messageId: typeof payload.id === "string" ? payload.id.trim() : "" };
    },
  };
}

/** A known provider rejection can be retried only for rate limiting. */
export function classifyProviderFailure(error: unknown): {
  uncertain: boolean;
  retryable: boolean;
  reason: string;
} {
  const reason = redactProviderError(error);
  if (error instanceof EmailProviderError) {
    if (error.outcome === "uncertain") return { uncertain: true, retryable: false, reason };
    return { uncertain: false, retryable: error.httpStatus === 429, reason };
  }
  return { uncertain: true, retryable: false, reason };
}
export function redactProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : "The email could not be sent.";
  return message
    .replace(/bearer\s+\S+/gi, "bearer [redacted]")
    .replace(/\b(?:re|sk)_[a-z0-9]+\b/gi, "[redacted]")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
    .slice(0, 300);
}
