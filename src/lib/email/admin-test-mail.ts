/**
 * One server-side test message.
 *
 * This does not read orders and does not notify customers. The recipient is
 * the fixed test address, never a value supplied by the caller, and never
 * the order-notice address.
 */

import { EmailProviderError, redactProviderError } from "@/lib/email/provider";

export const ADMINISTRATOR_TEST_RECIPIENT = "jobnax640@gmail.com";

const REJECTED = "The test message can be sent only to the administrator.";

export function administratorTestRecipient(requested: string | null | undefined): string {
  if (requested == null || requested.trim() === "") return ADMINISTRATOR_TEST_RECIPIENT;
  if (requested.trim().toLowerCase() !== ADMINISTRATOR_TEST_RECIPIENT.toLowerCase()) {
    throw new EmailProviderError(REJECTED, null, "rejected");
  }
  return ADMINISTRATOR_TEST_RECIPIENT;
}

export async function sendAdministratorTestEmail(input: {
  apiKey: string;
  from: string;
  requestedRecipient?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{ messageId: string }> {
  const recipient = administratorTestRecipient(input.requestedRecipient);
  const apiKey = input.apiKey.trim();
  const from = input.from.trim();
  if (!apiKey || !from) {
    throw new EmailProviderError("Email delivery is disabled.", null, "rejected");
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: "NAX test message / رسالة اختبار",
        html: "<p>This is a NAX server test for the administrator. It is not an order notice and it does not confirm a payment.</p>",
        text: "This is a NAX server test for the administrator. It is not an order notice and it does not confirm a payment.",
      }),
    });
  } catch (error) {
    throw new EmailProviderError(redactProviderError(error), null, "uncertain");
  }

  if (!response.ok) {
    throw new EmailProviderError(
      `The email provider rejected the message (HTTP ${response.status}).`,
      response.status,
      response.status >= 500 || response.status === 408 ? "uncertain" : "rejected",
    );
  }

  const payload = (await response.json()) as { id?: unknown };
  const messageId = typeof payload.id === "string" ? payload.id.trim() : "";
  if (!messageId) {
    throw new EmailProviderError("The provider did not confirm a message id.", null, "uncertain");
  }
  return { messageId };
}
