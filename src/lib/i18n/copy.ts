import { translate, type TranslationValues } from "./locale";
import { getRequestLocale } from "./request-locale";
import type { TranslationKey } from "./translations";

/** Server-side translator bound to the request locale. */
export async function getCopy() {
  const locale = await getRequestLocale();
  const t = (key: TranslationKey, values?: TranslationValues) => translate(locale, key, values);
  return { locale, t };
}
