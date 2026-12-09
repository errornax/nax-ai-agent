import { cookies } from "next/headers";
import { documentLocale, LOCALE_COOKIE_NAME } from "./locale";
import type { Locale } from "./translations";

/** The locale for this request, from the preference cookie. Defaults to Arabic. */
export async function getRequestLocale(): Promise<Locale> {
  const store = await cookies();
  return documentLocale(store.get(LOCALE_COOKIE_NAME)?.value).lang;
}
