/**
 * Structured logging.
 *
 * A single thin wrapper around console output that emits one JSON object per
 * line in production and a readable line in development. It deliberately does
 * not log secrets — callers pass structured fields and the redactor scrubs
 * anything that looks like a credential.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogFields {
  [key: string]: unknown;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "secret",
  "apikey",
  "api_key",
  "authorization",
  "otp",
  "cardnumber",
  "iban",
]);

function redact(fields: LogFields): LogFields {
  const out: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = REDACTED_KEYS.has(key.toLowerCase()) ? "[redacted]" : value;
  }
  return out;
}

function minLevel(): LogLevel {
  const configured = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return configured in LEVEL_ORDER ? (configured as LogLevel) : "info";
}

function emit(level: LogLevel, message: string, fields: LogFields = {}) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel()]) return;

  const payload = {
    ts: new Date().toISOString(),
    level,
    message,
    ...redact(fields),
  };

  if (process.env.NODE_ENV === "production") {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(payload));
    return;
  }

  const detail = Object.keys(fields).length > 0 ? ` ${JSON.stringify(redact(fields))}` : "";
  // eslint-disable-next-line no-console
  console.log(`${payload.ts} ${level.toUpperCase().padEnd(5)} ${message}${detail}`);
}

export const logger = {
  debug: (message: string, fields?: LogFields) => emit("debug", message, fields),
  info: (message: string, fields?: LogFields) => emit("info", message, fields),
  warn: (message: string, fields?: LogFields) => emit("warn", message, fields),
  error: (message: string, fields?: LogFields) => emit("error", message, fields),
};
