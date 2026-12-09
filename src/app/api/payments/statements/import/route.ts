import { prisma } from "@/lib/prisma";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { importStatement } from "@/lib/services/statement-service";

export const dynamic = "force-dynamic";

/** The largest statement file we accept, in bytes. */
const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;

/**
 * Import a bank statement file.
 *
 * Requires the `bank_statements.import` permission. The importer never asks
 * for bank credentials and never stores them.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("bank_statements.import");
  if (auth instanceof Response) return auth;
  const session = auth;

  const form = await request.formData().catch(() => null);
  if (!form) {
    return Response.json({ error: "Expected a file upload." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "No file was uploaded." }, { status: 400 });
  }

  if (file.size > MAX_STATEMENT_BYTES) {
    return Response.json(
      { error: "A statement file may be at most 10 MB." },
      { status: 413 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // Excel files are binary; they are decoded to text before parsing.
  const content = file.name.toLowerCase().endsWith(".csv")
    ? buffer.toString("utf8")
    : decodeSpreadsheet(buffer);

  try {
    const result = await importStatement(content, file.name, session.userId);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "The statement could not be imported." },
      { status: 400 },
    );
  }
}

/**
 * Decode a spreadsheet into rows.
 *
 * A minimal XLSX reader: it unzips the workbook and reads the shared strings
 * and the first worksheet. If the file cannot be read, the operator is told
 * to export as CSV rather than being shown a confusing parse error.
 */
function decodeSpreadsheet(buffer: Buffer): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { readXlsxRows } = require("@/lib/xlsx-reader") as {
    readXlsxRows: (buffer: Buffer) => string[][] | null;
  };
  const rows = readXlsxRows(buffer);

  if (!rows) {
    throw new Error(
      "This spreadsheet could not be read. Please export the statement as a CSV file and import it again.",
    );
  }

  return rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\n");
}

function escapeCsvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
