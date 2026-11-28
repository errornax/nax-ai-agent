export type Locale = "en" | "ar";

export const LOCALES: Locale[] = ["en", "ar"];

export const LOCALE_DIRECTION: Record<Locale, "ltr" | "rtl"> = {
  en: "ltr",
  ar: "rtl",
};

export const LOCALE_LABEL: Record<Locale, string> = {
  en: "English",
  ar: "العربية",
};

/**
 * Translation catalogue.
 *
 * English is the source of truth; every key must exist in both locales.
 * Arabic strings are authored with proper Arabic grammar and are laid out
 * with RTL rather than being a mechanical mirror of the English order.
 */
const en = {
  "app.name": "NEXUS AI CORPORATION",
  "app.shortName": "NEXUS AI",
  "app.tagline": "Digital products, delivered under control.",

  "nav.overview": "Overview",
  "nav.office": "Virtual Office",
  "nav.employees": "Employees",
  "nav.orders": "Orders",
  "nav.payments": "Payments",
  "nav.customers": "Customers",
  "nav.products": "Products",
  "nav.supplier": "Supplier",
  "nav.purchasing": "Purchasing",
  "nav.delivery": "Delivery",
  "nav.finance": "Finance",
  "nav.agents": "AI Agents",
  "nav.approvals": "Approvals",
  "nav.audit": "Audit Trail",
  "nav.settings": "Settings",
  "nav.section.operations": "Operations",
  "nav.section.commerce": "Commerce",
  "nav.section.governance": "Governance",

  "header.search": "Search orders, customers, products…",
  "header.searchShort": "Search",
  "header.notifications": "Notifications",
  "header.notificationsEmpty": "You're all caught up.",
  "header.profile": "Account",
  "header.theme": "Toggle theme",
  "header.language": "Language",
  "header.menu": "Open menu",

  "breadcrumb.home": "Home",
  "breadcrumb.current": "Current page",

  "page.title": "Overview",
  "page.subtitle": "Company-wide operational status at a glance.",
  "page.breadcrumb": "Overview",

  "action.retry": "Try again",
  "action.cancel": "Cancel",
  "action.confirm": "Confirm",
  "action.close": "Close",
  "action.save": "Save",
  "action.search": "Search",
  "action.clear": "Clear",

  "state.loading": "Loading…",
  "state.empty.title": "Nothing here yet",
  "state.empty.description": "Records will appear here as activity occurs.",
  "state.error.title": "Something went wrong",
  "state.error.description": "The page could not be loaded. Please try again.",

  "error.notFound.title": "Page not found",
  "error.notFound.description":
    "The page you are looking for does not exist or has been moved.",
  "error.notFound.action": "Back to overview",

  "overview.employees": "Employees",
  "overview.orders": "Open orders",
  "overview.pendingApprovals": "Pending approvals",
  "overview.revenue": "Order value",

  "employees.title": "AI Employees",
  "employees.subtitle": "Individual agents with responsibilities and task histories.",
  "employees.empty.title": "No employees registered",
  "employees.empty.description": "Seeded employees will appear here.",

  "orders.title": "Orders",
  "orders.subtitle": "Every order passes through the audited workflow state machine.",
  "orders.empty.title": "No orders yet",
  "orders.empty.description": "Orders appear here once customers place them.",
  "orders.reference": "Reference",
  "orders.customer": "Customer",
  "orders.status": "Status",
  "orders.total": "Total",
  "orders.created": "Created",

  "audit.title": "Audit Trail",
  "audit.subtitle": "Append-only record of every business action.",
  "audit.empty.title": "No audited activity yet",
  "audit.empty.description": "Actions appear as soon as the workflow runs.",
  "audit.action": "Action",
  "audit.entity": "Entity",
  "audit.actor": "Actor",
  "audit.order": "Order",
  "audit.when": "When",

  "role.ceo": "Chief Executive Officer",
  "role.customer_operations": "Customer Operations Manager",
  "role.supplier_research": "Supplier Research Specialist",
  "role.purchasing": "Purchasing and Payment Specialist",
  "role.digital_delivery": "Digital Delivery Specialist",
  "role.quality_assurance": "Quality Assurance and Risk Officer",
  "role.finance": "Finance and Accounting Officer",

  "status.idle": "Idle",
  "status.working": "Working",
  "status.waiting": "Waiting",
  "status.offline": "Offline",
  "status.error": "Error",
} as const;

const ar: Record<keyof typeof en, string> = {
  "app.name": "شركة نكسوس للذكاء الاصطناعي",
  "app.shortName": "نكسوس للذكاء الاصطناعي",
  "app.tagline": "منتجات رقمية، تُسلَّم تحت السيطرة.",

  "nav.overview": "نظرة عامة",
  "nav.office": "المكتب الافتراضي",
  "nav.employees": "الموظفون",
  "nav.orders": "الطلبات",
  "nav.payments": "المدفوعات",
  "nav.customers": "العملاء",
  "nav.products": "المنتجات",
  "nav.supplier": "المورّد",
  "nav.purchasing": "المشتريات",
  "nav.delivery": "التسليم",
  "nav.finance": "المالية",
  "nav.agents": "الوكلاء الذكيون",
  "nav.approvals": "الموافقات",
  "nav.audit": "سجل التدقيق",
  "nav.settings": "الإعدادات",
  "nav.section.operations": "العمليات",
  "nav.section.commerce": "التجارة",
  "nav.section.governance": "الحوكمة",

  "header.search": "ابحث في الطلبات والعملاء والمنتجات…",
  "header.searchShort": "بحث",
  "header.notifications": "الإشعارات",
  "header.notificationsEmpty": "لا توجد إشعارات جديدة.",
  "header.profile": "الحساب",
  "header.theme": "تبديل المظهر",
  "header.language": "اللغة",
  "header.menu": "فتح القائمة",

  "breadcrumb.home": "الرئيسية",
  "breadcrumb.current": "الصفحة الحالية",

  "page.title": "نظرة عامة",
  "page.subtitle": "الحالة التشغيلية للشركة في لمحة واحدة.",
  "page.breadcrumb": "نظرة عامة",

  "action.retry": "أعد المحاولة",
  "action.cancel": "إلغاء",
  "action.confirm": "تأكيد",
  "action.close": "إغلاق",
  "action.save": "حفظ",
  "action.search": "بحث",
  "action.clear": "مسح",

  "state.loading": "جارٍ التحميل…",
  "state.empty.title": "لا توجد بيانات بعد",
  "state.empty.description": "ستظهر السجلات هنا عند حدوث النشاط.",
  "state.error.title": "حدث خطأ ما",
  "state.error.description": "تعذّر تحميل الصفحة. يُرجى المحاولة مرة أخرى.",

  "error.notFound.title": "الصفحة غير موجودة",
  "error.notFound.description": "الصفحة التي تبحث عنها غير موجودة أو تم نقلها.",
  "error.notFound.action": "العودة إلى النظرة العامة",

  "overview.employees": "الموظفون",
  "overview.orders": "الطلبات المفتوحة",
  "overview.pendingApprovals": "الموافقات المعلّقة",
  "overview.revenue": "قيمة الطلبات",

  "employees.title": "الموظفون الذكيون",
  "employees.subtitle": "وكلاء مستقلون بمسؤوليات وسجل مهام.",
  "employees.empty.title": "لا يوجد موظفون مسجّلون",
  "employees.empty.description": "سيظهر الموظفون المهيّؤون هنا.",

  "orders.title": "الطلبات",
  "orders.subtitle": "كل طلب يمرّ عبر آلة الحالات المُدقَّقة.",
  "orders.empty.title": "لا توجد طلبات بعد",
  "orders.empty.description": "تظهر الطلبات هنا بمجرد أن يضعها العملاء.",
  "orders.reference": "الرقم المرجعي",
  "orders.customer": "العميل",
  "orders.status": "الحالة",
  "orders.total": "الإجمالي",
  "orders.created": "تاريخ الإنشاء",

  "audit.title": "سجل التدقيق",
  "audit.subtitle": "سجل لا يُعدَّل لكل إجراء تجاري.",
  "audit.empty.title": "لا يوجد نشاط مدقّق بعد",
  "audit.empty.description": "تظهر الإجراءات فور تشغيل سير العمل.",
  "audit.action": "الإجراء",
  "audit.entity": "الكيان",
  "audit.actor": "المنفِّذ",
  "audit.order": "الطلب",
  "audit.when": "الوقت",

  "role.ceo": "الرئيس التنفيذي",
  "role.customer_operations": "مدير عمليات العملاء",
  "role.supplier_research": "أخصائي بحث المورّدين",
  "role.purchasing": "أخصائي المشتريات والمدفوعات",
  "role.digital_delivery": "أخصائي التسليم الرقمي",
  "role.quality_assurance": "مسؤول الجودة والمخاطر",
  "role.finance": "مسؤول المالية والمحاسبة",

  "status.idle": "خامل",
  "status.working": "يعمل",
  "status.waiting": "في الانتظار",
  "status.offline": "غير متصل",
  "status.error": "خطأ",
};

export type TranslationKey = keyof typeof en;

export const catalogues: Record<Locale, Record<TranslationKey, string>> = { en, ar };
