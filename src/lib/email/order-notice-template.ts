/**
 * The administrator notice for a newly placed order.
 *
 * The message names the order, the customer, the packages, the amount and
 * the payment status. It does not carry a receipt, a tracking code, a
 * supplier cost, or an approval token. The admin link is the normal order
 * page, which still requires a signed-in session.
 */

export interface NewOrderEmailFacts {
  orderId: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  packages: string[];
  amount: string;
  currency: string;
  createdAt: string;
  paymentStatus: string;
  paymentMethod: string;
  baseUrl: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  adminUrl: string;
}

export function trustedOrigin(value: string, nodeEnv: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("The order link could not be built.");
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("The order link could not be built.");
  }
  const host = url.hostname.toLowerCase();
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const production = nodeEnv === "production";
  if (production) {
    if (url.protocol !== "https:" || local) throw new Error("The order link could not be built.");
  } else if (url.protocol === "http:" && !local) {
    throw new Error("The order link could not be built.");
  } else if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The order link could not be built.");
  }
  return url.origin;
}

export function adminOrderUrl(baseUrl: string, orderId: string, nodeEnv = process.env.NODE_ENV ?? "development"): string {
  const id = orderId.trim();
  if (!/^[\w-]+$/.test(id)) throw new Error("The order link could not be built.");
  return `${trustedOrigin(baseUrl, nodeEnv)}/orders/${id}`;
}

export function renderNewOrderEmail(facts: NewOrderEmailFacts): RenderedEmail {
  const adminUrl = adminOrderUrl(facts.baseUrl, facts.orderId);
  const packages = facts.packages.length > 0 ? facts.packages : ["—"];
  const status = facts.paymentStatus.trim() || "UNPAID";
  const subject = `New order ${facts.reference} / طلب جديد ${facts.reference}`;
  const packageLines = packages.map((name) => escapeHtml(name)).join("<br>");
  const packageText = packages.join(", ");

  const html = `<!DOCTYPE html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f1ea;color:#1c1915;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="wrap" style="max-width:560px;background:#ffffff;border:1px solid #e4ddd0;border-radius:12px;">
          <tr>
            <td style="padding:22px 22px 8px;font-family:Tahoma,Arial,sans-serif;">
              <p style="margin:0;font-size:12px;letter-spacing:0.08em;color:#8a5a2b;">NAX AI AGENT COMPANY</p>
            </td>
          </tr>
          <tr>
            <td dir="rtl" lang="ar" style="padding:8px 22px 18px;font-family:Tahoma,Arial,sans-serif;text-align:right;">
              <h1 style="margin:0 0 8px;font-size:22px;line-height:1.4;">طلب جديد بانتظار المراجعة</h1>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#3f3a33;">وصل طلب من المتجر. هذا الإشعار لا يعني أن الحوالة وصلت، ولا أن المبلغ تم التحقق منه، ولا أن الطلب معتمد.</p>
              ${factsTable(facts, packageLines, status, "ar")}
              <p style="margin:16px 0 0;"><a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#1c1915;color:#ffffff;text-decoration:none;border-radius:8px;padding:10px 16px;font-size:14px;">فتح الطلب في لوحة الإدارة</a></p>
            </td>
          </tr>
          <tr>
            <td dir="ltr" lang="en" style="padding:8px 22px 22px;font-family:Tahoma,Arial,sans-serif;text-align:left;border-top:1px solid #eee6d9;">
              <h2 style="margin:12px 0 8px;font-size:18px;line-height:1.4;">A new order is waiting for review</h2>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#3f3a33;">A storefront order has arrived. This notice does not mean the transfer was received, the amount was verified, or the order was approved.</p>
              ${factsTable(facts, packageLines, status, "en")}
              <p style="margin:16px 0 0;"><a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#1c1915;color:#ffffff;text-decoration:none;border-radius:8px;padding:10px 16px;font-size:14px;">Open the order</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "NAX AI AGENT COMPANY",
    `طلب جديد ${facts.reference}`,
    `العميل: ${facts.customerName}`,
    `البريد: ${facts.customerEmail}`,
    `الهاتف: ${facts.customerPhone}`,
    `الباقة: ${packageText}`,
    `المبلغ: ${facts.amount} ${facts.currency}`,
    `وسيلة الدفع: ${facts.paymentMethod || "—"}`,
    `تاريخ الطلب: ${facts.createdAt}`,
    `حالة الدفع: ${status === "UNPAID" ? "غير مدفوعة (UNPAID)" : status}`,
    "هذا الإشعار لا يعني أن الحوالة وصلت أو أن الطلب معتمد.",
    `الطلب: ${adminUrl}`,
    "",
    `New order ${facts.reference}`,
    `Customer: ${facts.customerName}`,
    `Email: ${facts.customerEmail}`,
    `Phone: ${facts.customerPhone}`,
    `Package: ${packageText}`,
    `Amount: ${facts.amount} ${facts.currency}`,
    `Payment method: ${facts.paymentMethod || "—"}`,
    `Created: ${facts.createdAt}`,
    `Payment status: ${status}`,
    "This notice does not mean the transfer was received or the order was approved.",
    adminUrl,
  ].join("\n");

  return { subject, html, text, adminUrl };
}

function factsTable(
  facts: NewOrderEmailFacts,
  packageLines: string,
  status: string,
  locale: "ar" | "en",
): string {
  const labels = locale === "ar"
    ? ["رقم الطلب", "العميل", "البريد", "الهاتف", "الباقة", "المبلغ", "وسيلة الدفع", "تاريخ الطلب", "حالة الدفع"]
    : ["Order", "Customer", "Email", "Phone", "Package", "Amount", "Payment method", "Created", "Payment status"];
  const values = [
    escapeHtml(facts.reference),
    escapeHtml(facts.customerName),
    escapeHtml(facts.customerEmail),
    escapeHtml(facts.customerPhone || "—"),
    packageLines,
    `${escapeHtml(facts.amount)} ${escapeHtml(facts.currency)}`,
    escapeHtml(facts.paymentMethod || "—"),
    escapeHtml(facts.createdAt),
    escapeHtml(locale === "ar" && status === "UNPAID" ? "غير مدفوعة (UNPAID)" : status),
  ];
  const rows = labels
    .map((label, index) => {
      const value = values[index] ?? "";
      return `<tr>
        <td style="padding:6px 0;font-size:13px;color:#6f675d;vertical-align:top;width:34%;">${label}</td>
        <td style="padding:6px 0;font-size:14px;color:#1c1915;">${value}</td>
      </tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === '"') return "&quot;";
    return "&#39;";
  });
}
