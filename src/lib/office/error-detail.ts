/** Remove credentials and cap task failure text before it enters an office snapshot. */
export function safeOfficeFailureDetail(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;

  let detail = value.trim();
  try {
    const parsed: unknown = JSON.parse(detail);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const message = [record.error, record.message, record.reason, record.code].find(
        (part): part is string => typeof part === "string" && part.trim().length > 0,
      );
      if (message) detail = message;
    }
  } catch {
    // Task results are commonly plain text; redact sensitive values below.
  }

  const sanitized = detail
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, "[database connection redacted]")
    .replace(/\bBearer\s+[^\s"'<>]+/gi, "Bearer [redacted]")
    .replace(/\b(api[_-]?key|secret|password|token|email|phone|iban|activation[_-]?code)\s*[:=]\s*[^\s,;"'<>]+/gi, "$1=[redacted]")
    .trim();

  return sanitized.slice(0, 500) || null;
}
