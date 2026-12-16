/**
 * Milestone 1 — the safe agent runtime.
 *
 * Provider calls use a mock fetch. Nothing in this file contacts a live model.
 */

import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_PROVIDER_RETRY_BUDGET,
  callConfiguredModel,
  type AiSettings,
  type ModelCallOptions,
} from "@/lib/services/ai-service";
import * as aiService from "@/lib/services/ai-service";
import { ROLE_FOR_KIND, runOrchestrator } from "@/lib/services/orchestrator";
import {
  HUMAN_ONLY_TASK_KINDS,
  TASK_KINDS,
  TaskError,
  enqueueTask,
  isHumanOnlyTaskKind,
  startTask,
} from "@/lib/services/task-service";

const SECRET = "sk-test-runtime-not-a-real-key";

// The agent runtime's live-provider path is guarded by shouldUseLiveAIModel(),
// which is true only in Production. These tests exercise that path with a mock
// fetch. NAX_ENV is honored in test environments (NODE_ENV=test) to allow
// this without spoofing production in real deployments.
process.env.NAX_ENV = "production";

function liveSettings(overrides: Partial<AiSettings> = {}): AiSettings {
  return {
    ...DEFAULT_AI_SETTINGS,
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    baseUrl: "https://provider.test",
    hasApiKey: true,
    apiKeySuffix: "tkey",
    demoMode: false,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function anthropicText(text: string) {
  return jsonResponse({ content: [{ type: "text", text }] });
}

async function callWith(
  fetchImpl: typeof fetch,
  overrides: Partial<ModelCallOptions> = {},
  settings: Partial<AiSettings> = {},
) {
  return callConfiguredModel(
    {
      system: "You advise only.",
      prompt: "Review the order and say what a person should decide.",
      agentName: "Naif",
    },
    {
      settings: liveSettings(settings),
      apiKey: SECRET,
      fetchImpl,
      retryBudget: DEFAULT_PROVIDER_RETRY_BUDGET,
      sleep: async () => {},
      ...overrides,
    },
  );
}

describe("provider boundary", () => {
  it("returns a successful live provider response", async () => {
    const fetchImpl = vi.fn(async () => anthropicText("Compare the recorded price."));
    const result = await callWith(fetchImpl);

    expect(result.executionStatus).toBe("succeeded");
    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.provider).toBe("anthropic");
    expect(result.model).toBe("claude-sonnet-5-5");
    expect(result.providerContacted).toBe(true);
    expect(result.attempts).toBe(1);
    expect(result.text).toBe("Compare the recorded price.");
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("returns demo output without contacting a provider", async () => {
    const fetchImpl = vi.fn();
    const result = await callWith(fetchImpl, {}, { demoMode: true });

    expect(result.executionMode).toBe("demo");
    expect(result.demoMode).toBe(true);
    expect(result.provider).toBe("local");
    expect(result.model).toBe("local-deterministic-reasoner");
    expect(result.providerContacted).toBe(false);
    expect(result.executionStatus).toBe("succeeded");
    expect(result.attempts).toBe(0);
    expect(result.text).toContain("DEMO MODE");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails when a live call has no credentials", async () => {
    const fetchImpl = vi.fn();
    const result = await callWith(fetchImpl, { apiKey: "   " });

    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.executionStatus).toBe("failed");
    expect(result.providerContacted).toBe(false);
    expect(result.attempts).toBe(0);
    expect(result.error).toBe("Provider credentials are not configured.");
    expect(result.text).toBe("");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a timeout after the retry budget is spent", async () => {
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        signal?.addEventListener("abort", () => {
          const error = new Error("timed out");
          error.name = "TimeoutError";
          reject(error);
        });
      });
    });

    const result = await callWith(fetchImpl as typeof fetch, {
      timeoutMs: 20,
      retryBudget: 1,
    });

    expect(result.executionStatus).toBe("timed_out");
    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.providerContacted).toBe(true);
    expect(result.attempts).toBe(2);
    expect(result.text).toBe("");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("stops after the retry budget on a retryable provider error", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "unavailable" }, 503));
    const result = await callWith(fetchImpl, { retryBudget: 2 });

    expect(result.executionStatus).toBe("failed");
    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.providerContacted).toBe(true);
    expect(result.attempts).toBe(3);
    expect(result.error).toBe("The provider returned 503.");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("does not retry an authentication error", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "unauthorized" }, 401));
    const result = await callWith(fetchImpl, { retryBudget: 2 });

    expect(result.executionStatus).toBe("failed");
    expect(result.attempts).toBe(1);
    expect(result.providerContacted).toBe(true);
    expect(result.demoMode).toBe(false);
    expect(result.error).toBe("The provider returned 401.");
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats a malformed provider body as a failure", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ content: "not-an-array" }));
    const result = await callWith(fetchImpl, { retryBudget: 2 });

    expect(result.executionStatus).toBe("failed");
    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.error).toBe("The provider response was malformed.");
    expect(result.attempts).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps a provider failure as a live failure", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ content: [] }));
    const result = await callWith(fetchImpl);

    expect(result.executionMode).toBe("live");
    expect(result.demoMode).toBe(false);
    expect(result.executionStatus).toBe("failed");
    expect(result.provider).toBe("anthropic");
    expect(result.text).toBe("");
    expect(result.text).not.toContain("DEMO MODE");
  });

  it("reads an OpenAI-compatible success body", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: "Record the observed price." } }] }),
    );
    const result = await callWith(
      fetchImpl,
      {},
      { provider: "openai_compatible", model: "gpt-4o-mini" },
    );

    expect(result.executionStatus).toBe("succeeded");
    expect(result.provider).toBe("openai_compatible");
    expect(result.model).toBe("gpt-4o-mini");
    expect(result.text).toBe("Record the observed price.");
    expect(result.demoMode).toBe(false);
  });
});

const createdTaskIds: string[] = [];

async function settingSnapshot(keys: string[]) {
  return prisma.systemSetting.findMany({ where: { key: { in: keys } } });
}

async function restoreSettings(
  rows: Array<{ key: string; value: string; category: string; description: string | null }>,
  keys: string[],
) {
  await prisma.systemSetting.deleteMany({ where: { key: { in: keys } } });
  if (rows.length > 0) {
    await prisma.systemSetting.createMany({
      data: rows.map((row) => ({
        key: row.key,
        value: row.value,
        category: row.category,
        description: row.description,
      })),
    });
  }
}

describe("orchestrator execution boundary", () => {
  const settingKeys = ["ai.orchestrator_enabled", "ai.demo_mode"];
  let previous: Array<{
    key: string;
    value: string;
    category: string;
    description: string | null;
  }> = [];

  afterAll(async () => {
    if (createdTaskIds.length > 0) {
      await prisma.task.deleteMany({ where: { id: { in: createdTaskIds } } });
    }
    await restoreSettings(previous, settingKeys);
    await prisma.$disconnect();
  });

  it("does not send a human-only task to the model", async () => {
    previous = await settingSnapshot(settingKeys);
    await prisma.systemSetting.upsert({
      where: { key: "ai.orchestrator_enabled" },
      create: { key: "ai.orchestrator_enabled", value: "true", category: "ai" },
      update: { value: "true" },
    });
    await prisma.systemSetting.upsert({
      where: { key: "ai.demo_mode" },
      create: { key: "ai.demo_mode", value: "true", category: "ai" },
      update: { value: "true" },
    });

    const purchase = await enqueueTask({
      title: "Runtime restricted purchase",
      kind: "prepare_purchase",
      priority: "urgent",
    });
    const delivery = await enqueueTask({
      title: "Runtime restricted delivery",
      kind: "prepare_delivery",
      priority: "urgent",
    });
    createdTaskIds.push(purchase.id, delivery.id);

    const spy = vi.spyOn(aiService, "callModel");
    const run = await runOrchestrator();
    const prompts = spy.mock.calls.map((call) => call[0].prompt);
    spy.mockRestore();

    for (const task of [purchase, delivery]) {
      const stored = await prisma.task.findUnique({ where: { id: task.id } });
      const result = JSON.parse(stored?.result ?? "{}") as {
        outcome?: string;
        businessActionTaken?: boolean;
        reason?: string;
      };

      expect(stored?.status).toBe("blocked");
      expect(stored?.startedAt).toBeNull();
      expect(result.outcome).toBe("restricted");
      expect(result.businessActionTaken).toBe(false);
      expect(result.reason).toContain("human administrator");

      const started = await prisma.auditLog.count({
        where: { entityId: task.id, action: { in: ["task.started", "task.execution_started"] } },
      });
      expect(started).toBe(0);

      const blocked = await prisma.auditLog.findFirst({
        where: { entityId: task.id, action: "task.restricted_blocked" },
      });
      expect(blocked).not.toBeNull();
    }

    expect(prompts.some((prompt) => prompt.includes("Runtime restricted purchase"))).toBe(false);
    expect(prompts.some((prompt) => prompt.includes("Runtime restricted delivery"))).toBe(false);
    expect(run.outcomes.find((item) => item.taskId === purchase.id)?.status).toBe("blocked");
    expect(isHumanOnlyTaskKind("prepare_purchase")).toBe(true);
    expect(isHumanOnlyTaskKind("answer_question")).toBe(false);
  });

  it("refuses to start a human-only task directly", async () => {
    const task = await enqueueTask({
      title: "Direct restricted purchase",
      kind: "prepare_purchase",
    });
    createdTaskIds.push(task.id);
    const employee = await prisma.employee.findFirst({ where: { role: "purchasing" } });
    expect(employee).not.toBeNull();

    await expect(startTask(task.id, employee!.id)).rejects.toBeInstanceOf(TaskError);

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored?.status).toBe("pending");
    expect(HUMAN_ONLY_TASK_KINDS).toContain("prepare_purchase");
    expect(HUMAN_ONLY_TASK_KINDS).toContain("prepare_delivery");
  });

  it("records advisory output without marking the business task complete", async () => {
    const task = await enqueueTask({
      title: "Runtime advisory question",
      description: "What should the administrator review?",
      kind: "answer_question",
      priority: "urgent",
    });
    createdTaskIds.push(task.id);

    const run = await runOrchestrator();
    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    const result = JSON.parse(stored?.result ?? "{}") as {
      outcome?: string;
      businessActionTaken?: boolean;
      executionMode?: string;
      provider?: string;
      model?: string;
      providerContacted?: boolean;
      executionStatus?: string;
    };

    expect(stored?.status).not.toBe("completed");
    expect(stored?.status).not.toBe("failed");
    expect(stored?.status).toBe("blocked");
    expect(result.outcome).toBe("advisory");
    expect(result.businessActionTaken).toBe(false);
    expect(result.executionMode).toBe("demo");
    expect(result.provider).toBe("local");
    expect(result.model).toBe("local-deterministic-reasoner");
    expect(result.providerContacted).toBe(false);
    expect(result.executionStatus).toBe("succeeded");
    expect(run.outcomes.find((item) => item.taskId === task.id)?.status).toBe("advisory");

    const advisory = await prisma.auditLog.findFirst({
      where: { entityId: task.id, action: "task.advisory_recorded" },
    });
    const demo = await prisma.auditLog.findFirst({
      where: { entityId: task.id, action: "task.demo_execution" },
    });
    expect(advisory).not.toBeNull();
    expect(demo).not.toBeNull();
    expect(JSON.stringify(advisory?.detail ?? "")).not.toContain(SECRET);
  });

  it("still routes every task kind to its employee role", () => {
    for (const kind of TASK_KINDS) {
      expect(ROLE_FOR_KIND[kind]).toEqual(expect.any(String));
    }
    expect(ROLE_FOR_KIND.prepare_purchase).toBe("purchasing");
    expect(ROLE_FOR_KIND.prepare_delivery).toBe("digital_delivery");
    expect(ROLE_FOR_KIND.verify_payment).toBe("finance");
    expect(ROLE_FOR_KIND.answer_question).toBe("ceo");
  });
});
