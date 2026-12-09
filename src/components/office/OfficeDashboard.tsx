"use client";

import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { moneyForDisplay, type MoneyLike } from "@/lib/money";
import type { OfficeEmployee, OfficeMetrics, OfficeTask } from "@/lib/types";

interface OfficeDashboardProps {
  metrics: OfficeMetrics;
  tasks: OfficeTask[];
  activity: Array<{
    id: string;
    action: string;
    actorName: string | null;
    actorRole?: string | null;
    createdAt: string;
  }>;
  employees: OfficeEmployee[];
  locale: "en" | "ar";
}

/**
 * The office dashboard.
 *
 * Every figure is a live count from the database. Where the company has no
 * data for a category, the panel says so rather than showing a made-up
 * number.
 */
export function OfficeDashboard({
  metrics,
  tasks,
  activity,
  employees,
  locale,
}: OfficeDashboardProps) {
  const isArabic = locale === "ar";

  const formatMoney = (amount: MoneyLike) => {
    const display = moneyForDisplay(amount);
    if (!Number.isFinite(display)) return "";
    return `${display.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${metrics.currency}`;
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {/* ---- Company overview ---- */}
      <Panel title={isArabic ? "نظرة عامة على الشركة" : "Company overview"}>
        <div className="grid grid-cols-2 gap-2">
          <Stat label={isArabic ? "الطلبات" : "Total orders"} value={metrics.totalOrders} />
          <Stat
            label={isArabic ? "العملاء" : "Customers"}
            value={metrics.totalCustomers}
          />
          <Stat
            label={isArabic ? "عمليات مكتملة" : "Completed"}
            value={metrics.completedOrders}
            tone="success"
          />
          <Stat
            label={isArabic ? "عمليات قيد التنفيذ" : "Pending"}
            value={metrics.pendingOrders}
            tone="warning"
          />
          <Stat
            label={isArabic ? "الموظفون" : "Employees"}
            value={metrics.totalEmployees}
          />
          <Stat
            label={isArabic ? "تنبيهات غير مقروءة" : "Unread alerts"}
            value={metrics.unreadAlerts}
            tone={metrics.unreadAlerts > 0 ? "warning" : "neutral"}
          />
        </div>
      </Panel>

      {/* ---- Task management ---- */}
      <Panel title={isArabic ? "إدارة المهام" : "Task management"}>
        <div className="grid grid-cols-3 gap-2">
          <Stat label={isArabic ? "معلّقة" : "Pending"} value={metrics.pendingTasks} />
          <Stat
            label={isArabic ? "قيد التنفيذ" : "In progress"}
            value={metrics.activeTasks}
            tone="accent"
          />
          <Stat
            label={isArabic ? "منجزة" : "Completed"}
            value={metrics.completedTasks}
            tone="success"
          />
        </div>

        {tasks.length > 0 ? (
          <ul className="mt-3 space-y-1.5">
            {tasks.slice(0, 6).map((task) => (
              <li
                key={task.id}
                className="flex items-center justify-between gap-2 rounded-[7px] bg-[var(--nx-surface-inset)] px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.75rem] text-[var(--nx-text-secondary)]">
                    {task.title}
                  </span>
                  <span className="block truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                    {task.assigneeId || task.assigneeName
                      ? employeeDisplayName(
                          employees.find((person) => person.id === task.assigneeId)?.role,
                          locale,
                          task.assigneeName,
                        )
                      : isArabic
                        ? "غير مسند"
                        : "Unassigned"}
                  </span>
                </span>
                <PriorityBadge priority={task.priority} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty label={isArabic ? "لا توجد مهام مسجلة" : "No tasks recorded."} />
        )}
      </Panel>

      {/* ---- Approvals ---- */}
      <Panel title={isArabic ? "الموافقات" : "Approvals"}>
        <div className="grid grid-cols-3 gap-2">
          <Stat
            label={isArabic ? "معلّقة" : "Pending"}
            value={metrics.pendingApprovals}
            tone={metrics.pendingApprovals > 0 ? "warning" : "neutral"}
          />
          <Stat
            label={isArabic ? "موافق عليها" : "Approved"}
            value={metrics.approvedApprovals}
            tone="success"
          />
          <Stat
            label={isArabic ? "مرفوضة" : "Rejected"}
            value={metrics.rejectedApprovals}
            tone={metrics.rejectedApprovals > 0 ? "error" : "neutral"}
          />
        </div>
      </Panel>

      {/* ---- Risk and quality ---- */}
      <Panel title={isArabic ? "المخاطر والجودة" : "Risk & quality"}>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label={isArabic ? "تنبيهات مفتوحة" : "Open risk alerts"}
            value={metrics.openRiskAlerts}
            tone={metrics.openRiskAlerts > 0 ? "error" : "success"}
          />
          <Stat
            label={isArabic ? "مراجعات جودة معلّقة" : "Quality reviews pending"}
            value={metrics.pendingQualityReviews}
            tone={metrics.pendingQualityReviews > 0 ? "warning" : "neutral"}
          />
        </div>

        <p className="mt-3 text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
          {isArabic
            ? "تظهر التنبيهات عندما تفشل مراجعة الجودة أو عندما يحتاج أمر إلى تدخل بشري."
            : "Alerts appear here when a quality inspection fails or an order needs a human decision."}
        </p>
      </Panel>

      {/* ---- Finance ---- */}
      <Panel title={isArabic ? "المالية" : "Finance"}>
        <div className="space-y-2">
          <div className="rounded-[8px] bg-[var(--nx-surface-inset)] px-3 py-2">
            <p className="text-[0.6875rem] text-[var(--nx-text-subtle)]">
              {isArabic ? "الإيرادات المؤكدة" : "Verified revenue"}
            </p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
              {formatMoney(metrics.verifiedRevenue)}
            </p>
          </div>

          <div className="rounded-[8px] bg-[var(--nx-surface-inset)] px-3 py-2">
            <p className="text-[0.6875rem] text-[var(--nx-text-subtle)]">
              {isArabic ? "مبالغ قيد التحصيل" : "Outstanding"}
            </p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
              {formatMoney(metrics.outstandingRevenue)}
            </p>
          </div>

          <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
            {isArabic
              ? "الإيراداتVerified محسوبة من المدفوعات التي تمت الموافقة عليها إدارياً فقط."
              : "Verified revenue counts only payments an administrator has approved."}
          </p>
        </div>
      </Panel>

      {/* ---- Operations ---- */}
      <Panel title={isArabic ? "العمليات" : "Operations"}>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label={isArabic ? "عمليات تسليم مكتملة" : "Deliveries completed"}
            value={metrics.completedDeliveries}
            tone="success"
          />
          <Stat
            label={isArabic ? "طلبات مفتوحة" : "Open orders"}
            value={metrics.pendingOrders}
            tone="accent"
          />
        </div>

        <div className="mt-3">
          <p className="nx-eyebrow">{isArabic ? "آخر الأنشطة" : "Recent activity"}</p>
          {activity.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {activity.slice(0, 5).map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 text-[0.6875rem]"
                >
                  <span className="min-w-0 truncate text-[var(--nx-text-secondary)]">
                    {entry.actorRole || entry.actorName
                      ? `${employeeDisplayName(entry.actorRole, locale, entry.actorName)} — `
                      : ""}
                    {entry.action}
                  </span>
                  <span className="shrink-0 tabular-nums text-[var(--nx-text-subtle)]">
                    {new Date(entry.createdAt).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty label={isArabic ? "لا يوجد نشاط مسجل" : "No activity recorded."} />
          )}
        </div>
      </Panel>
    </div>
  );
}

/**
 * One dashboard panel.
 */
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="nx-panel p-4">
      <h3 className="mb-3 text-[0.8125rem] font-semibold text-[var(--nx-text)]">{title}</h3>
      {children}
    </section>
  );
}

/**
 * One figure.
 */
function Stat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success" | "warning" | "error" | "accent";
}) {
  const toneClass = {
    neutral: "text-[var(--nx-text)]",
    success: "text-[var(--nx-success)]",
    warning: "text-[var(--nx-warning)]",
    error: "text-[var(--nx-error)]",
    accent: "text-[var(--nx-accent)]",
  }[tone];

  return (
    <div className="rounded-[8px] bg-[var(--nx-surface-inset)] px-3 py-2">
      <p className="truncate text-[0.6875rem] text-[var(--nx-text-subtle)]">{label}</p>
      <p className={`mt-0.5 text-xl font-semibold tabular-nums ${toneClass}`}>{value}</p>
    </div>
  );
}

/**
 * A task's priority.
 */
function PriorityBadge({ priority }: { priority: string }) {
  const tone: BadgeTone =
    priority === "urgent" ? "error" : priority === "high" ? "warning" : "neutral";

  return (
    <StatusBadge tone={tone} className="shrink-0">
      {priority}
    </StatusBadge>
  );
}

/**
 * The empty state for a panel with no data.
 */
function Empty({ label }: { label: string }) {
  return (
    <p className="mt-2 rounded-[8px] border border-dashed border-[var(--nx-border)] px-3 py-3 text-center text-[0.6875rem] text-[var(--nx-text-subtle)]">
      {label}
    </p>
  );
}
