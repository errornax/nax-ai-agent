/**
 * Bank statement parsing.
 *
 * Statements are supplied as CSV or Excel by staff. The importer never asks
 * for, and never stores, bank login credentials — it only reads a file the
 * operator already has.
 *
 * The parser is deliberately forgiving about column naming but strict about
 * the data it produces: a row that cannot be understood is reported, not
 * silently coerced.
 */

import { createHash } from "node:crypto";
import { moneyDiffersByMoreThan, type MoneyLike } from "../money";
import { AMOUNT_TOLERANCE } from "./reconciliation";

export interface ParsedTransaction {
  transactionReference?: string | null;
  accountIdentifier?: string | null;
  amount: number;
  currency: string;
  direction: "credit" | "debit";
  valueDate?: Date | null;
  counterparty?: string | null;
  transferReference?: string | null;
}

export interface ParseResult {
  rows: ParsedTransaction[];
  /** Rows that could not be understood, with the reason. */
  errors: Array<{ row: number; reason: string; raw: string }>;
  /** The columns the parser recognised. */
  detectedColumns: string[];
  /** The number of rows in the source file. */
  totalRows: number;
}

export class StatementParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatementParseError";
  }
}

/** Column name aliases, lower-cased and stripped of separators. */
const COLUMN_ALIASES: Record<string, keyof ParsedTransaction> = {
  transactionreference: "transactionReference",
  transactionid: "transactionReference",
  transactionref: "transactionReference",
  bankreference: "transactionReference",
  流水号: "transactionReference",
  交易流水号: "transactionReference",

  accountidentifier: "accountIdentifier",
  account: "accountIdentifier",
  accountnumber: "accountIdentifier",
  receivingaccount: "accountIdentifier",
  收款账号: "accountIdentifier",

  amount: "amount",
  金额: "amount",
  transactionamount: "amount",
  value: "amount",

  currency: "currency",
  currencycode: "currency",
  币种: "currency",

  direction: "direction",
  type: "direction",
  debitcredit: "direction",
  transactiontype: "direction",
  收支: "direction",

  valuedate: "valueDate",
  date: "valueDate",
  transactiondate: "valueDate",
  postingdate: "valueDate",
  日期: "valueDate",
  交易日期: "valueDate",

  counterparty: "counterparty",
  description: "counterparty",
  narrative: "counterparty",
  details: "counterparty",
  merchant: "counterparty",
  对方户名: "counterparty",
  摘要: "counterparty",

  // The customer's own reference. "Reference" on its own is ambiguous, so it
  // is only used when no specific reference column is present.
  reference: "transferReference",
  transferreference: "transferReference",
  customerreference: "transferReference",
  paymentreference: "transferReference",
  客户备注: "transferReference",
  附言: "transferReference",
};

/**
 * Aliases that name a field unambiguously. A column whose name appears here
 * always wins over a generic alias for the same field.
 */
const SPECIFIC_ALIASES = new Set([
  "transactionreference",
  "transactionid",
  "transactionref",
  "bankreference",
  "流水号",
  "交易流水号",

  "accountidentifier",
  "accountnumber",
  "receivingaccount",
  "收款账号",

  "transactionamount",

  "currencycode",

  "debitcredit",
  "transactiontype",

  "valuedate",
  "transactiondate",
  "postingdate",
  "交易日期",

  "transferreference",
  "customerreference",
  "paymentreference",
  "客户备注",
  "附言",
]);


function normaliseKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_\-.]/g, "");
}

/**
 * A deliberately small CSV reader.
 *
 * Handles quoted fields, embedded commas, embedded newlines and doubled
 * quotes — enough for real bank exports, without pulling in a dependency.
 */
export function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = content.replace(/^﻿/, ""); // strip a BOM

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      // Skip blank lines.
      if (row.length > 1 || row[0].trim().length > 0) {
        rows.push(row);
      }
      row = [];
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0].trim().length > 0) {
      rows.push(row);
    }
  }

  return rows;
}

/** Parse a number that may use a comma as a thousands separator. */
function parseAmount(value: string): number | null {
  const cleaned = value.replace(/[\s,]/g, "").replace(/[^0-9.\-]/g, "");
  if (cleaned.length === 0) return null;

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;

  return parsed;
}

/** Parse a date in the common formats bank exports use. */
function parseDate(value: string): Date | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  // ISO first.
  const iso = Date.parse(trimmed);
  if (!Number.isNaN(iso)) {
    const date = new Date(iso);
    // Reject values that parsed to something nonsensical.
    if (date.getFullYear() > 1970 && date.getFullYear() < 2200) {
      return date;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY.
  const dmy = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (dmy) {
    const date = new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
    );
    if (!Number.isNaN(date.getTime())) return date;
  }

  // YYYY/MM/DD.
  const ymd = trimmed.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (ymd) {
    const date = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
}

/** Work out whether a row is money in or money out. */
function parseDirection(value: string, amount: number): "credit" | "debit" {
  const normalised = value.trim().toLowerCase();

  if (
    normalised.includes("debit") ||
    normalised.includes("withdraw") ||
    normalised.includes("out") ||
    normalised.includes("dr") ||
    normalised.includes("支出") ||
    normalised.includes("付款") ||
    normalised.includes("转出")
  ) {
    return "debit";
  }

  if (
    normalised.includes("credit") ||
    normalised.includes("deposit") ||
    normalised.includes("in") ||
    normalised.includes("cr") ||
    normalised.includes("收入") ||
    normalised.includes("收款") ||
    normalised.includes("转入")
  ) {
    return "credit";
  }

  // No direction given: a negative amount is money out.
  return amount < 0 ? "debit" : "credit";
}

/**
 * Parse a statement file into transactions.
 *
 * @param content The file contents as text.
 * @param defaultCurrency Used when the statement has no currency column.
 */
export function parseStatement(
  content: string,
  defaultCurrency = "SAR",
): ParseResult {
  if (!content || content.trim().length === 0) {
    throw new StatementParseError("The statement file is empty.");
  }

  const rows = parseCsv(content);

  if (rows.length < 2) {
    throw new StatementParseError(
      "The statement must contain a header row and at least one transaction row.",
    );
  }

  const header = rows[0].map(normaliseKey);
  const columnMap = new Map<number, keyof ParsedTransaction>();

  // A field may only be claimed once, and a specific column name always
  // beats a generic one. "Transaction ID" must win over "Reference" for the
  // bank's own reference, while "Reference" can still supply the customer's
  // transfer reference.
  const candidates = new Map<keyof ParsedTransaction, Array<{ index: number; specific: boolean }>>();

  header.forEach((name, index) => {
    const field = COLUMN_ALIASES[name];
    if (!field) return;
    const list = candidates.get(field) ?? [];
    list.push({ index, specific: SPECIFIC_ALIASES.has(name) });
    candidates.set(field, list);
  });

  for (const [field, list] of candidates) {
    // Prefer a specific alias; among equals, the leftmost column wins.
    const specific = list.filter((entry) => entry.specific);
    const pool = specific.length > 0 ? specific : list;
    pool.sort((a, b) => a.index - b.index);
    columnMap.set(pool[0].index, field);
  }

  const mappedValues = [...columnMap.values()];
  if (!mappedValues.includes("amount")) {
    throw new StatementParseError(
      `No amount column was found. Looked for: ${Object.keys(COLUMN_ALIASES)
        .filter((key) => COLUMN_ALIASES[key] === "amount")
        .join(", ")}.`,
    );
  }

  const detectedColumns = [...columnMap.entries()].map(
    ([index, field]) => `${rows[0][index] ?? index} -> ${field}`,
  );

  const parsed: ParsedTransaction[] = [];
  const errors: ParseResult["errors"] = [];

  for (let r = 1; r < rows.length; r += 1) {
    const raw = rows[r];
    const line = raw.join(",");

    if (line.trim().length === 0) continue;

    const record: {
    amount?: number;
    currency?: string;
    direction?: string;
    valueDate?: Date;
    transactionReference?: string;
    accountIdentifier?: string;
    counterparty?: string;
    transferReference?: string;
  } = {};

    for (const [index, field] of columnMap.entries()) {
      const value = raw[index] ?? "";
      switch (field) {
        case "amount":
          record.amount = parseAmount(value) ?? undefined;
          break;
        case "currency":
          record.currency = value.trim() || defaultCurrency;
          break;
        case "direction":
          record.direction = value.trim();
          break;
        case "valueDate":
          record.valueDate = parseDate(value) ?? undefined;
          break;
        default:
          record[field] = value.trim() || undefined;
          break;
      }
    }

    if (record.amount === undefined) {
      errors.push({ row: r + 1, reason: "The amount could not be read.", raw: line });
      continue;
    }

    const amount = Math.abs(record.amount);
    // The sign of the parsed amount is a signal in its own right: a negative
    // amount with no explicit direction column means money left the account.
    const signedAmount = record.amount ?? 0;
    const direction = parseDirection(record.direction ?? "", signedAmount);

    parsed.push({
      transactionReference: record.transactionReference ?? null,
      accountIdentifier: record.accountIdentifier ?? null,
      amount,
      currency: (record.currency ?? defaultCurrency).toUpperCase().slice(0, 3),
      direction,
      valueDate: record.valueDate ?? null,
      counterparty: record.counterparty ?? null,
      transferReference: record.transferReference ?? null,
    });
  }

  return {
    rows: parsed,
    errors,
    detectedColumns,
    totalRows: rows.length - 1,
  };
}

/**
 * A stable hash of the file contents.
 * Used to refuse a statement that has already been imported.
 */
export function hashStatement(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/**
 * Check whether a received amount agrees with the expected amount.
 * A shortfall or overpayment is a mismatch, not a match.
 */
export function amountsAgree(received: MoneyLike, expected: MoneyLike): boolean {
  return !moneyDiffersByMoreThan(received, expected, AMOUNT_TOLERANCE);
}
