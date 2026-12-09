/**
 * Double-submit CSRF token selection.
 *
 * The browser attaches the cookie. The header must be a copy of that cookie
 * at the moment the request is sent. A token remembered from an earlier JSON
 * body is not authoritative: another response, another tab, or a session
 * change may have replaced the cookie since.
 *
 * This module never repeats a mutation. Callers that issue a purchase,
 * approval, payment, or delivery must send that request once.
 */

/** Read one cookie from a `Cookie` header or from `document.cookie`. */
export function readCookieValue(cookieHeader: string, name: string): string | null {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    if (trimmed.slice(0, separator) !== name) continue;

    const raw = trimmed.slice(separator + 1);
    if (!raw) return null;

    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  return null;
}

/**
 * The token to echo.
 *
 * When the cookie is present, it wins even if `rememberedToken` is different.
 * When the cookie is absent, the remembered token is not used: the browser
 * will not send a cookie it does not have, so the header cannot match.
 */
export function selectDoubleSubmitToken(
  cookieValue: string | null | undefined,
  rememberedToken: string | null | undefined,
): string | null {
  if (typeof cookieValue === "string" && cookieValue.length > 0) {
    return cookieValue;
  }

  if (rememberedToken) return null;
  return null;
}

/** The cookie value currently visible to this document, if any. */
export function readBrowserCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  return selectDoubleSubmitToken(readCookieValue(document.cookie, name), null);
}

const inflightByKey = new Map<string, Promise<string | null>>();

async function issueAndRead(cookieName: string, issuePath: string): Promise<string | null> {
  try {
    await fetch(issuePath, { credentials: "same-origin", cache: "no-store" });
  } catch {
    return readBrowserCookie(cookieName);
  }

  return readBrowserCookie(cookieName);
}

/**
 * Return the current CSRF cookie, asking the server to issue one when it is
 * missing. Concurrent callers for the same cookie and path share one request.
 */
export async function ensureBrowserCsrf(
  cookieName: string,
  issuePath: string,
): Promise<string | null> {
  const existing = readBrowserCookie(cookieName);
  if (existing) return existing;

  const key = `${cookieName}\n${issuePath}`;
  const pending = inflightByKey.get(key);
  if (pending) return pending;

  const request = issueAndRead(cookieName, issuePath).finally(() => {
    inflightByKey.delete(key);
  });
  inflightByKey.set(key, request);
  return request;
}

/**
 * Ask the issuer to confirm the cookie, then read whatever the browser stored.
 *
 * Login GET reuses a cookie it can already see, so this does not rotate a
 * token another tab is holding. It is a token fetch, not a second mutation.
 */
export async function refreshBrowserCsrf(
  cookieName: string,
  issuePath: string,
): Promise<string | null> {
  return issueAndRead(cookieName, issuePath);
}
