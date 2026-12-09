/**
 * Public marketing source for the Claude Code API Access offering.
 *
 * Prices, durations, session limits, model names and copy live here.
 * This module does not read or write the database. The offering is not a
 * storefront catalogue row, so a plan cannot be added to the cart from it.
 */

import type { Locale } from "@/lib/i18n/translations";

export interface LocalizedText {
  readonly ar: string;
  readonly en: string;
}

export interface NaxPlan {
  readonly id: "daily" | "monthly-basic" | "monthly-advanced" | "monthly-professional";
  readonly name: LocalizedText;
  readonly priceSar: number;
  readonly durationDays: number;
  readonly concurrentSessions: number;
  readonly description: LocalizedText;
}

export const NAX_BRAND = "NAX";

export const CLAUDE_CODE_PRODUCT_ID = "claude-code-api-access";

/** The four plans are sold through the bank-transfer checkout. */
export const CLAUDE_CODE_CHECKOUT_AVAILABLE = true;

export const CLAUDE_CODE_PRODUCT_NAME = "Claude Code API Access";

export const claudeCodeHero = {
  headline: {
    ar: "هل تريد تطوير مشاريعك وبرمجة تطبيقات ومواقع باحترافية بمساعدة نماذج Claude المتقدمة؟",
    en: "Do you want to develop your projects and build applications and websites professionally with advanced Claude models?",
  },
  description: {
    ar: "نوفر لك API متوافقاً مع Claude Code، مع باقات متعددة تناسب المطورين والمبرمجين والمستخدمين المحترفين.",
    en: "We provide an API compatible with Claude Code, with several plans for developers, programmers and professional users.",
  },
} as const satisfies { headline: LocalizedText; description: LocalizedText };

export const claudeCodeCtas = {
  plans: { ar: "استعرض الباقات", en: "View the plans" },
  service: { ar: "تعرف على الخدمة", en: "Learn about the service" },
  purchase: { ar: "اشترِ الآن", en: "Buy now" },
} as const satisfies Record<string, LocalizedText>;

export const claudeCodeIntroduction: LocalizedText = {
  ar: "Claude Code API Access عرض للوصول إلى واجهة متوافقة مع Claude Code. تعرض هذه الصفحة اسم المنتج والباقات وأسماء النماذج كما وُردت. لا يعني العرض أن النماذج تعمل الآن، ولا أن الطلب يُنفَّذ تلقائياً.",
  en: "Claude Code API Access is an offering for access to an API compatible with Claude Code. This page presents the product name, plans and model names as supplied. The presentation does not mean the models are operating now, and it does not fulfil an order automatically.",
};

export const claudeCodeBenefits: readonly LocalizedText[] = [
  {
    ar: "باقات بأسعار معلنة بالريال السعودي، بلا خصومات إضافية.",
    en: "Plans with published prices in Saudi riyals, and no extra discounts.",
  },
  {
    ar: "مدة كل باقة وحدّ الجلسات المتزامنة ظاهران قبل إرسال الطلب.",
    en: "Each plan shows its duration and concurrent-session limit before a request is sent.",
  },
  {
    ar: "الشراء تحويل بنكي. لا يُخصم المبلغ تلقائياً، ولا يُسلَّم الاشتراك قبل اعتماد المسؤول.",
    en: "Payment is a bank transfer. Nothing is charged automatically, and the subscription is not delivered before an administrator confirms it.",
  },
];

/** Supplied marketing names. Availability is not independently verified. */
export const claudeCodeModels: readonly string[] = [
  "Claude Opus 5.5",
  "Claude Sonnet 5.5",
  "Claude Haiku 5.5",
  "Fable 5.2",
];

export const claudeCodeModelDisclaimer: LocalizedText = {
  ar: "أسماء النماذج معلومات تسويقية موردة، ولم تتحقق منها NAX بشكل مستقل. توفرها يخضع لتأكيد المورّد، وليس إعلاناً بأنها متاحة أو عاملة.",
  en: "These model names are supplied marketing information. NAX has not independently verified them. Availability is subject to supplier confirmation, and is not a statement that the models are available or operational.",
};

export const claudeCodePlans: readonly NaxPlan[] = [
  {
    id: "daily",
    name: { ar: "باقة اليوم الواحد", en: "Daily plan" },
    priceSar: 25,
    durationDays: 1,
    concurrentSessions: 1,
    description: {
      ar: "وصول ليوم واحد، مع جلسة واحدة متزامنة.",
      en: "Access for one day, with one concurrent session.",
    },
  },
  {
    id: "monthly-basic",
    name: { ar: "الباقة الشهرية الأساسية", en: "Monthly Basic" },
    priceSar: 139,
    durationDays: 30,
    concurrentSessions: 1,
    description: {
      ar: "وصول لثلاثين يوماً، مع جلسة واحدة متزامنة.",
      en: "Access for thirty days, with one concurrent session.",
    },
  },
  {
    id: "monthly-advanced",
    name: { ar: "الباقة الشهرية المتقدمة", en: "Monthly Advanced" },
    priceSar: 199,
    durationDays: 30,
    concurrentSessions: 2,
    description: {
      ar: "وصول لثلاثين يوماً، مع جلستين متزامنتين.",
      en: "Access for thirty days, with two concurrent sessions.",
    },
  },
  {
    id: "monthly-professional",
    name: { ar: "الباقة الشهرية الاحترافية", en: "Monthly Professional" },
    priceSar: 269,
    durationDays: 30,
    concurrentSessions: 3,
    description: {
      ar: "وصول لثلاثين يوماً، مع ثلاث جلسات متزامنة.",
      en: "Access for thirty days, with three concurrent sessions.",
    },
  },
];

export const claudeCodeFeaturesIntro: LocalizedText = {
  ar: "النقاط التالية تصف الخدمة المقصودة. ليست تأكيداً من المورّد بأن كل خاصية تعمل حالياً.",
  en: "The points below describe the intended service. They are not a supplier confirmation that each capability is operating now.",
};

export const claudeCodeFeatures: readonly LocalizedText[] = [
  { ar: "التكامل مع Claude Code", en: "Claude Code integration" },
  { ar: "دعم الطرفية وسطر الأوامر", en: "Terminal and CLI support" },
  { ar: "التوافق مع إضافة VS Code", en: "VS Code extension compatibility" },
  { ar: "إعداد بيئة Claude Code", en: "Claude Code environment setup" },
  { ar: "جدولة ذكية من مصادر متعددة", en: "Smart multi-source scheduling" },
  { ar: "الوصول إلى النماذج المدعومة عبر API", en: "Access to supported models through the API" },
];

export const claudeCodeAudience: readonly LocalizedText[] = [
  { ar: "مطوّرو المواقع والتطبيقات", en: "Website and application developers" },
  { ar: "مستخدمو Cursor و VS Code", en: "Cursor and VS Code users" },
  { ar: "مطوّرو Next.js و React", en: "Next.js and React developers" },
  { ar: "أصحاب المشاريع التقنية", en: "Technology project owners" },
  { ar: "مطوّرو أتمتة الذكاء الاصطناعي", en: "AI automation developers" },
];

export const claudeCodeFaq: readonly { question: LocalizedText; answer: LocalizedText }[] = [
  {
    question: {
      ar: "كيف أشتري إحدى الباقات؟",
      en: "How do I buy a plan?",
    },
    answer: {
      ar: "زر «اشترِ الآن» يفتح إتمام الطلب لهذه الباقة. بعد التأكيد يُنشأ طلب برقم، ثم تظهر بيانات التحويل وإرفاق الإيصال.",
      en: "Buy now opens checkout for that plan. After confirmation an order number is created, then the transfer details and receipt upload are shown.",
    },
  },
  {
    question: {
      ar: "هل النماذج المذكورة متاحة الآن؟",
      en: "Are the listed models available now?",
    },
    answer: {
      ar: "لا نعلن ذلك. الأسماء معلومات تسويقية موردة، وتوفرها يخضع لتأكيد المورّد.",
      en: "We do not state that. The names are supplied marketing information, and availability is subject to supplier confirmation.",
    },
  },
  {
    question: {
      ar: "هل يصدر الموقع مفتاح API أو رمز تفعيل؟",
      en: "Does the site issue an API key or an activation code?",
    },
    answer: {
      ar: "لا. هذه الصفحة لا تصدر مفاتيح ولا رموز تفعيل ولا بيانات دخول.",
      en: "No. This page does not issue keys, activation codes or credentials.",
    },
  },
  {
    question: {
      ar: "أين المنتجات المنشورة حالياً؟",
      en: "Where are the products already on sale?",
    },
    answer: {
      ar: "في كتالوج المتجر أسفل هذه الصفحة وفي صفحة المنتجات. تُشترى عبر السلة والتحويل البنكي، ثم تُراجع قبل التسليم.",
      en: "In the store catalogue on this page and on the products page. They are bought through the cart and a bank transfer, then reviewed before delivery.",
    },
  },
];

export const claudeCodePurchaseNotice: LocalizedText = {
  ar: "اختر الباقة ثم اضغط «اشترِ الآن». الدفع تحويل بنكي، والطلب يُراجع قبل التسليم. لا يُخصم المبلغ تلقائياً ولا يُنشأ كود تفعيل عند الشراء.",
  en: "Choose a plan and press Buy now. Payment is a bank transfer, and the order is reviewed before delivery. Nothing is charged automatically, and no activation code is created at checkout.",
};

export const claudeCodeSections = {
  service: { ar: "الخدمة", en: "The service" },
  models: { ar: "أسماء النماذج", en: "Model names" },
  plans: { ar: "الباقات", en: "Plans" },
  features: { ar: "ما تصفه الخدمة", en: "What the service describes" },
  audience: { ar: "لمن هذه الخدمة", en: "Who it is for" },
  faq: { ar: "أسئلة عن العرض", en: "Questions about the offering" },
  contact: { ar: "التواصل والدعم", en: "Contact and support" },
  catalogue: { ar: "الكتالوج المنشور", en: "Published catalogue" },
} as const satisfies Record<string, LocalizedText>;

export const claudeCodeCatalogueNote: LocalizedText = {
  ar: "المنتجات أدناه سجلات المتجر الحالية. أسعارها وأوصافها مستقلة عن باقات Claude Code API Access، والشراء يتم من صفحة كل منتج.",
  en: "The products below are the current store records. Their prices and descriptions are separate from the Claude Code API Access plans, and purchase starts on each product page.",
};

export const claudeCodeContactBody: LocalizedText = {
  ar: "للاستفسار عن طلب قائم أو عن باقة Claude Code API Access، أرسل رسالة من صفحة الدعم. الرسالة تُحفظ للمراجعة ولا تُرسل بريداً إلى العميل من هذه الصفحة.",
  en: "For an existing order or a Claude Code API Access plan, send a message from the support page. The message is stored for review. This page does not email the customer.",
};

export function textFor(locale: Locale, text: LocalizedText): string {
  return text[locale];
}

export function planById(planId: string): NaxPlan | undefined {
  return claudeCodePlans.find((plan) => plan.id === planId);
}

export function planDurationLabel(locale: Locale, days: number): string {
  if (locale === "ar") {
    if (days === 1) return "يوم واحد";
    return `${days} يوماً`;
  }
  if (days === 1) return "1 day";
  return `${days} days`;
}

export function planSessionLabel(locale: Locale, sessions: number): string {
  if (locale === "ar") {
    if (sessions === 1) return "جلسة واحدة متزامنة";
    if (sessions === 2) return "جلستان متزامنتان";
    return `${sessions} جلسات متزامنة`;
  }
  if (sessions === 1) return "1 concurrent session";
  return `${sessions} concurrent sessions`;
}

export function planCheckoutHref(planId: string): string {
  return `/storefront/checkout?plan=${encodeURIComponent(planId)}`;
}

export function manualReviewHref(planId: string): string {
  return `/storefront/contact?product=${CLAUDE_CODE_PRODUCT_ID}&plan=${encodeURIComponent(planId)}`;
}

/** Draft for the existing support form. Unknown plans produce no draft and no price. */
export function manualReviewDraft(locale: Locale, planId: string | undefined): string | null {
  if (!planId) return null;
  const plan = planById(planId);
  if (!plan) return null;
  const name = textFor(locale, plan.name);
  if (locale === "ar") {
    return `أرغب في مراجعة يدوية لـ${name} من ${CLAUDE_CODE_PRODUCT_NAME} بسعر ${plan.priceSar} SAR. أفهم أن هذا الطلب لا يخصم مبلغاً ولا ينشئ طلباً في السلة.`;
  }
  return `I would like a manual review of ${name} for ${CLAUDE_CODE_PRODUCT_NAME} at ${plan.priceSar} SAR. I understand this request does not charge a payment or create a cart order.`;
}
