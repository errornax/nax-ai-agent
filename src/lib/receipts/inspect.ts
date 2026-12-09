/**
 * Receipt file inspection.
 *
 * The browser's file extension and Content-Type are not evidence. The
 * decision uses the file size and the leading bytes of the content.
 */

import { createHash, timingSafeEqual } from "node:crypto";

export const RECEIPT_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;

export type ReceiptContentType = (typeof RECEIPT_CONTENT_TYPES)[number];

/** Five mebibytes. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export type ReceiptInspection =
  | {
      ok: true;
      contentType: ReceiptContentType;
      sizeBytes: number;
      checksum: string;
    }
  | { ok: false; reason: string };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PDF = Buffer.from("%PDF-");
const RIFF = Buffer.from("RIFF");
const WEBP = Buffer.from("WEBP");

/**
 * Identify a receipt from its bytes.
 *
 * A claimed type is accepted only when it names the same type the bytes
 * actually are. An empty claim is ignored. A mismatch is rejected.
 */
export function inspectReceipt(bytes: Buffer, claimedType?: string | null): ReceiptInspection {
  if (bytes.length === 0) {
    return { ok: false, reason: "The receipt file is empty." };
  }

  if (bytes.length > MAX_RECEIPT_BYTES) {
    return { ok: false, reason: "A receipt may be at most 5 MB." };
  }

  const contentType = detectReceiptType(bytes);
  if (!contentType) {
    return { ok: false, reason: "The receipt must be a PNG, JPEG, WebP, or PDF file." };
  }

  const claimed = normaliseClaimedType(claimedType);
  if (claimed.kind === "unknown") {
    return { ok: false, reason: "The receipt type is not supported." };
  }
  if (claimed.kind === "known" && claimed.contentType !== contentType) {
    return { ok: false, reason: "The receipt content does not match the declared file type." };
  }

  return {
    ok: true,
    contentType,
    sizeBytes: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function detectReceiptType(bytes: Buffer): ReceiptContentType | null {
  if (isPng(bytes)) return "image/png";
  if (isJpeg(bytes)) return "image/jpeg";
  if (isWebp(bytes)) return "image/webp";
  if (isPdf(bytes)) return "application/pdf";
  return null;
}

function isPng(bytes: Buffer): boolean {
  return bytes.length >= 24 && bytes.subarray(0, PNG.length).equals(PNG) && bytes.subarray(12, 16).toString("ascii") === "IHDR";
}

function isJpeg(bytes: Buffer): boolean {
  return bytes.length >= 4 && bytes.subarray(0, JPEG.length).equals(JPEG) && bytes.includes(Buffer.from([0xff, 0xd9]));
}

function isWebp(bytes: Buffer): boolean {
  if (bytes.length < 16 || !bytes.subarray(0, 4).equals(RIFF) || !bytes.subarray(8, 12).equals(WEBP)) {
    return false;
  }
  const chunk = bytes.subarray(12, 16).toString("ascii");
  return chunk === "VP8 " || chunk === "VP8L" || chunk === "VP8X";
}

function isPdf(bytes: Buffer): boolean {
  if (bytes.length < PDF.length + 5 || !bytes.subarray(0, PDF.length).equals(PDF)) return false;
  const tail = bytes.subarray(Math.max(0, bytes.length - 2048)).toString("latin1");
  return tail.includes("%%EOF");
}

function normaliseClaimedType(
  value: string | null | undefined,
): { kind: "absent" } | { kind: "known"; contentType: ReceiptContentType } | { kind: "unknown" } {
  if (!value) return { kind: "absent" };
  const type = value.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type === "" || type === "application/octet-stream") return { kind: "absent" };
  if (type === "image/jpg") return { kind: "known", contentType: "image/jpeg" };
  if ((RECEIPT_CONTENT_TYPES as readonly string[]).includes(type)) {
    return { kind: "known", contentType: type as ReceiptContentType };
  }
  return { kind: "unknown" };
}

/**
 * Whether two access codes are the same.
 *
 * A different length returns false before the constant-time comparison.
 */
export function accessCodesMatch(stored: string, supplied: string): boolean {
  const left = Buffer.from(stored.trim().toUpperCase());
  const right = Buffer.from(supplied.trim().toUpperCase());
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** A download name that cannot break a Content-Disposition header. */
export function safeDownloadName(filename: string, contentType: ReceiptContentType): string {
  const cleaned = filename.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^[._]+/, "").slice(0, 80);
  const extension = contentType === "application/pdf"
    ? ".pdf"
    : contentType === "image/png"
      ? ".png"
      : contentType === "image/webp"
        ? ".webp"
        : ".jpg";
  const base = cleaned.length > 0 ? cleaned : "receipt";
  return base.toLowerCase().endsWith(extension) ? base : `${base}${extension}`;
}

export function contentDisposition(kind: "inline" | "attachment", filename: string): string {
  return `${kind}; filename="${filename.replace(/["\r\n\\]/g, "")}"`;
}
