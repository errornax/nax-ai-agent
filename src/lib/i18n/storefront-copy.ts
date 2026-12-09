/**
 * Display-layer Arabic for the seeded storefront catalogue.
 *
 * Stored product rows stay in English. English mode returns those stored
 * strings. Arabic mode overlays a translation for the known slugs and for
 * the exact stored titles, and leaves unknown products unchanged.
 * SKUs, slugs and supplier references are never rewritten.
 */

import type { Locale } from "./translations";

interface ArabicProductCopy {
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  deliveryInstructions: string;
}

const BY_SLUG: Record<string, ArabicProductCopy> = {
  "nex-prod-001": {
    title: "NEXUS AI — حزمة الإنتاجية (سنة واحدة)",
    shortDescription: "اشتراك لسنة واحدة في حزمة NEXUS AI للإنتاجية.",
    description:
      "اشتراك لسنة واحدة في حزمة NEXUS AI للإنتاجية. يشمل تطبيقي سطح المكتب والجوال، والدعم ذا الأولوية، وكل التحديثات التي تصدر خلال مدة الاشتراك.\n\nتُرسل بيانات التفعيل إلى بريدك الإلكتروني بعد اعتماد الطلب.",
    category: "البرمجيات",
    deliveryInstructions:
      "يُرسل مفتاح التفعيل إلى بريدك الإلكتروني فور اعتماد الطلب. احتفظ برقم الطلب للمراجعة.",
  },
  "nex-team-005": {
    title: "NEXUS AI — مساحة عمل الفريق (5 مقاعد)",
    shortDescription: "خمسة مقاعد في مساحة عمل الفريق من NEXUS AI.",
    description:
      "خمسة مقاعد في مساحة عمل الفريق من NEXUS AI، مع مشاريع مشتركة وسجل نشاط ودعم ذي أولوية للفريق.",
    category: "البرمجيات",
    deliveryInstructions:
      "سيتواصل فريقنا معك بالبريد الإلكتروني لتخصيص المقاعد وإعداد مساحة العمل.",
  },
  "nex-api-10k": {
    title: "NEXUS AI — حزمة وصول API (10,000 استدعاء)",
    shortDescription: "عشرة آلاف استدعاء لواجهة API مع تقارير الاستخدام.",
    description:
      "عشرة آلاف استدعاء لواجهة NEXUS AI API مع تحديد المعدّل وتقارير الاستخدام ودعم بالبريد الإلكتروني.",
    category: "أدوات المطوّرين",
    deliveryInstructions: "يُرسل مفتاح API وبيانات الاعتماد إلى بريدك الإلكتروني بعد اعتماد الطلب.",
  },
  "nex-anl-001": {
    title: "NEXUS AI — إضافة التحليلات (سنوي)",
    shortDescription: "تحليلات متقدمة ولوحات مخصصة لمدة سنة.",
    description:
      "تضيف تحليلات متقدمة ولوحات مخصصة وتصديرات مجدولة إلى اشتراك NEXUS AI القائم.",
    category: "الإضافات",
    deliveryInstructions: "تُفعَّل الإضافات في بداية دورة الفوترة التالية بعد الاعتماد.",
  },
};

const STORED_TITLE_TO_SLUG: Record<string, string> = {
  "NEXUS AI — Productivity Suite (1 Year)": "nex-prod-001",
  "NEXUS AI — Team Workspace (5 Seats)": "nex-team-005",
  "NEXUS AI — API Access Bundle (10,000 Calls)": "nex-api-10k",
  "NEXUS AI — Analytics Add-on (Annual)": "nex-anl-001",
};

const CATEGORY_AR: Record<string, string> = {
  Software: "البرمجيات",
  "Developer Tools": "أدوات المطوّرين",
  "Add-ons": "الإضافات",
};

function arabicCopy(slug?: string | null, title?: string | null): ArabicProductCopy | undefined {
  if (slug && BY_SLUG[slug]) return BY_SLUG[slug];
  const fromTitle = title ? STORED_TITLE_TO_SLUG[title] : undefined;
  return fromTitle ? BY_SLUG[fromTitle] : undefined;
}

/** Category chip and heading. The stored category is what filters still query. */
export function presentCategory(locale: Locale, category: string): string {
  if (locale !== "ar") return category;
  return CATEGORY_AR[category] ?? category;
}

/** Product title. Unknown products keep the stored English title. */
export function presentProductTitle(
  locale: Locale,
  title: string,
  slug?: string | null,
): string {
  if (locale !== "ar") return title;
  return arabicCopy(slug, title)?.title ?? title;
}

export function presentDeliveryInstructions(
  locale: Locale,
  instructions: string | null,
  slug?: string | null,
  title?: string | null,
): string | null {
  if (instructions == null || locale !== "ar") return instructions;
  return arabicCopy(slug, title)?.deliveryInstructions ?? instructions;
}

interface StorefrontFields {
  slug?: string | null;
  title: string;
  shortDescription?: string | null;
  description?: string | null;
  category?: string | null;
  deliveryInstructions?: string | null;
}

/** Overlay Arabic display copy onto a storefront product. Stored fields are not written. */
export function presentStorefront<T extends StorefrontFields>(locale: Locale, product: T): T {
  if (locale !== "ar") return product;
  const copy = arabicCopy(product.slug, product.title);
  if (!copy) {
    return {
      ...product,
      category: product.category ? presentCategory(locale, product.category) : product.category,
    };
  }
  return {
    ...product,
    title: copy.title,
    shortDescription: product.shortDescription == null ? product.shortDescription : copy.shortDescription,
    description: product.description == null ? product.description : copy.description,
    category: product.category == null ? product.category : copy.category,
    deliveryInstructions:
      product.deliveryInstructions == null ? product.deliveryInstructions : copy.deliveryInstructions,
  };
}
