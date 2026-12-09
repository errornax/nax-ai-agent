"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useI18n } from "@/components/providers/I18nProvider";
import { employeeDisplayName } from "@/lib/employees/display-name";

interface AgentRow {
  id: string;
  name: string;
  role: string;
  title: string;
  agentStatus: string;
  currentTask: string | null;
  taskCount: number;
  messageCount: number;
}

/**
 * The agents console.
 *
 * Shows the real state of each agent: its status, the task it is working on,
 * how many tasks it has completed and how many messages it has sent. Nothing
 * here is simulated.
 */
export function AgentsConsole({
  agents,
  demoMode,
  orchestratorEnabled,
}: {
  agents: AgentRow[];
  demoMode: boolean;
  orchestratorEnabled: boolean;
}) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const { locale, t } = useI18n();
  const adminFetch = useAdminFetch();
  const [running, setRunning] = useState(false);

  async function runOrchestrator() {
    setRunning(true);

    try {
      const response = await adminFetch("/api/agents/orchestrate", { method: "POST" });
      const payload = (await response.json()) as {
        error?: string;
        summary?: string;
        dispatched?: number;
        blocked?: number;
      };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("agents.orchestratorFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        return;
      }

      push({
        tone: "success",
        title: payload.summary ?? t("agents.finished"),
        description: payload.blocked
          ? t("agents.blockedCount", { count: payload.blocked })
          : undefined,
      });

      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="nx-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={demoMode ? "warning" : "success"} dot>
            {demoMode ? t("settings.demo") : t("settings.live")}
          </StatusBadge>
          <StatusBadge tone={orchestratorEnabled ? "success" : "neutral"} dot>
            {orchestratorEnabled ? t("agents.orchestratorOn") : t("agents.orchestratorOff")}
          </StatusBadge>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={running}
          disabled={!orchestratorEnabled}
          onClick={runOrchestrator}
        >
          {t("agents.run")}
        </Button>
      </div>

      {demoMode && (
        <div className="nx-panel border-[var(--nx-warning-border)] p-4">
          <p className="text-[0.8125rem] font-medium text-[var(--nx-warning)]">
            {t("agents.demoTitle")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
            {t("agents.demoBody")}
          </p>
        </div>
      )}

      {agents.length === 0 ? (
        <section className="nx-panel">
          <EmptyState
            title={t("empty.agents.title")}
            description={t("empty.agents.description")}
          />
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <article key={agent.id} className="nx-panel p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-[var(--nx-text)]">
                    {employeeDisplayName(agent.role, locale, agent.name)}
                  </h3>
                  <p className="truncate text-xs text-[var(--nx-text-muted)]">{agent.title}</p>
                </div>
                <StatusBadge
                  tone={
                    agent.agentStatus === "working"
                      ? "success"
                      : agent.agentStatus === "error"
                        ? "error"
                        : "neutral"
                  }
                  dot
                >
                  {agent.agentStatus}
                </StatusBadge>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--nx-border-subtle)] pt-4 text-xs">
                <div>
                  <dt className="text-[var(--nx-text-subtle)]">{t("common.tasks")}</dt>
                  <dd className="mt-0.5 tabular-nums text-[var(--nx-text-secondary)]">
                    {agent.taskCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--nx-text-subtle)]">{t("common.messages")}</dt>
                  <dd className="mt-0.5 tabular-nums text-[var(--nx-text-secondary)]">
                    {agent.messageCount}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[var(--nx-text-subtle)]">{t("employees.currentTask")}</dt>
                  <dd className="mt-0.5 text-[var(--nx-text-secondary)]">
                    {agent.currentTask ?? t("agents.idleLong")}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
