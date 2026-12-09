import { Noto_Sans_Arabic } from "next/font/google";

/**
 * Arabic glyphs for the shared font stack.
 *
 * Applied as a CSS variable, not as the element's font class, so Latin text
 * keeps Inter. The browser uses this face only for characters Inter lacks.
 */
export const arabicFont = Noto_Sans_Arabic({
  subsets: ["arabic"],
  display: "swap",
  variable: "--font-arabic",
  adjustFontFallback: false,
});
