import { describe, expect, it } from "vitest";
import {
  MAX_RECEIPT_BYTES,
  accessCodesMatch,
  contentDisposition,
  inspectReceipt,
} from "@/lib/receipts/inspect";
import { jpegReceipt, pdfReceipt, pngReceipt, webpReceipt } from "./receipt-samples";

describe("receipt inspection", () => {
  it("accepts PNG, JPEG, WebP, and PDF from their signatures", () => {
    expect(inspectReceipt(pngReceipt, "image/png")).toMatchObject({ ok: true, contentType: "image/png" });
    expect(inspectReceipt(jpegReceipt, "image/jpg")).toMatchObject({ ok: true, contentType: "image/jpeg" });
    expect(inspectReceipt(webpReceipt, "image/webp")).toMatchObject({ ok: true, contentType: "image/webp" });
    expect(inspectReceipt(pdfReceipt, "application/pdf")).toMatchObject({ ok: true, contentType: "application/pdf" });
  });

  it("rejects an empty file, a file over 5 MB, a truncated file, and a type that does not match the bytes", () => {
    expect(inspectReceipt(Buffer.alloc(0), "image/png").ok).toBe(false);
    const oversized = Buffer.alloc(MAX_RECEIPT_BYTES + 1);
    pngReceipt.copy(oversized);
    expect(inspectReceipt(oversized, "image/png").ok).toBe(false);
    expect(inspectReceipt(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png").ok).toBe(false);
    expect(inspectReceipt(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg").ok).toBe(false);
    expect(inspectReceipt(Buffer.from("%PDF-1.4\n"), "application/pdf").ok).toBe(false);
    expect(inspectReceipt(pdfReceipt, "image/png").ok).toBe(false);
    expect(inspectReceipt(Buffer.from("<html><script>alert(1)</script></html>"), "image/png").ok).toBe(false);
    expect(inspectReceipt(Buffer.from([0x4d, 0x5a, 0x00]), "application/pdf").ok).toBe(false);
    expect(inspectReceipt(pngReceipt, "image/gif").ok).toBe(false);
  });

  it("does not treat a matching access code as public knowledge of a different code", () => {
    expect(accessCodesMatch("AB12-CD34", "ab12-cd34")).toBe(true);
    expect(accessCodesMatch("AB12-CD34", "AB12-CD35")).toBe(false);
    expect(accessCodesMatch("AB12-CD34", "")).toBe(false);
  });

  it("keeps the download header on one line", () => {
    expect(contentDisposition("attachment", "a\r\nb.png")).toBe('attachment; filename="ab.png"');
  });
});
