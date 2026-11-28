"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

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
          title: "The orchestrator could not run",
          description: payload.error ?? "Please try again.",
        });
        return;
      }

      push({
        tone: "success",
        title: payload.summary ?? "The orchestrator finished.",
        description: payload.blocked
          ? `${payload.blocked} task(s) need attention.`
          : undefined,
      });

      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="nx-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={demoMode ? "warning" : "success"} dot>
            {demoMode ? "DEMO MODE" : "Live model"}
          </StatusBadge>
          <StatusBadge tone={orchestratorEnabled ? "success" : "neutral"} dot>
            {orchestratorEnabled ? "Orchestrator on" : "Orchestrator off"}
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
          Run orchestrator now
        </Button>
      </div>

      {demoMode && (
        <div className="nx-panel border-[var(--nx-warning-border)] p-4">
          <p className="text-[0.8125rem] font-medium text-[var(--nx-warning)]">
            The agents are running on the deterministic local reasoner.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
            No model provider is configured, so no language model is being called. The agents
            still plan and explain, and every action they suggest still needs a person to
            perform it. Configure a provider in Settings → AI to enable real model calls.
          </p>
        </div>
      )}

      {agents.length === 0 ? (
        <section className="nx-panel">
          <EmptyState
            title="No agents registered"
            description="The seeded employees will appear here."
          />
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <article key={agent.id} className="nx-panel p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-[var(--nx-text)]">
                    {agent.name}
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
                  <dt className="text-[var(--nx-text-subtle)]">Tasks</dt>
                  <dd className="mt-0.5 tabular-nums text-[var(--nx-text-secondary)]">
                    {agent.taskCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--nx-text-subtle)]">Messages</dt>
                  <dd className="mt-0.5 tabular-nums text-[var(--nx-text-secondary)]">
                    {agent.messageCount}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[var(--nx-text-subtle)]">Current task</dt>
                  <dd className="mt-0.5 text-[var(--nx-text-secondary)]">
                    {agent.currentTask ?? "Idle — awaiting an assignment."}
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
