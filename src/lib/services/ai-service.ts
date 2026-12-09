/**
 * The AI model provider boundary.
 *
 * The agents need a language model. This module is the single seam between
 * the application and whatever model is configured.
 *
 * Two hard rules shape it:
 *
 *   1. **API keys never reach the browser.** Keys are read from the server
 *      environment and from `SystemSetting` rows on the server only. The
 *      settings API returns a masked value and never the key itself.
 *
 *   2. **DEMO MODE is explicit and visible.** When no provider is
 *      configured, the agents still work, but they run on a deterministic
 *      local reasoner that explains what it decided. That mode is reported
 *      in the UI as DEMO MODE, so it is never mistaken for a real model.
 *
 * Supported providers are OpenAI-compatible HTTP APIs (which covers OpenAI
 * itself, Anthropic's compatible gateways, and local servers such as Ollama
 * and LM Studio). The Anthropic Messages API is also supported directly.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isProduction, shouldUseLiveAIModel } from "@/lib/environment";

export const PROVIDERS = ["anthropic", "openai_compatible"] as const;
export type Provider = (typeof PROVIDERS)[number];

/**
 * The setting keys that hold the AI configuration.
 */
export const AI_SETTING_KEYS = {
  provider: "ai.provider",
  model: "ai.model",
  apiKey: "ai.api_key",
  baseUrl: "ai.base_url",
  temperature: "ai.temperature",
  maxTokens: "ai.max_tokens",
  demoMode: "ai.demo_mode",
  orchestratorEnabled: "ai.orchestrator_enabled",
  orchestratorIntervalSeconds: "ai.orchestrator_interval_seconds",
} as const;

/**
 * The agent models. Each employee may use a different model, and the
 * administrator may change any of them.
 */
export const AGENT_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export type AgentModel = (typeof AGENT_MODELS)[number];

export interface AiSettings {
  provider: Provider;
  model: string;
  /** Whether an API key is present. The key itself is never included. */
  hasApiKey: boolean;
  /** The last four characters of the key, for identification only. */
  apiKeySuffix: string | null;
  baseUrl: string | null;
  temperature: number;
  maxTokens: number;
  /** Whether the agents are running on the deterministic local reasoner. */
  demoMode: boolean;
  /** Whether the orchestrator is allowed to dispatch tasks. */
  orchestratorEnabled: boolean;
  orchestratorIntervalSeconds: number;
}

/**
 * The default settings, used when nothing has been configured.
 */
export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  hasApiKey: false,
  apiKeySuffix: null,
  baseUrl: null,
  temperature: 0.2,
  maxTokens: 2048,
  demoMode: true,
  orchestratorEnabled: false,
  orchestratorIntervalSeconds: 60,
};

/**
 * Read a setting from the database, or fall back to the environment.
 */
async function readSetting(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

/**
 * Read the AI configuration.
 *
 * The returned object never contains the API key. It contains only whether
 * a key exists and the last four characters of it.
 */
export async function readAiSettings(): Promise<AiSettings> {
  const [provider, model, apiKey, baseUrl, temperature, maxTokens, demoMode, enabled, interval] =
    await Promise.all([
      readSetting(AI_SETTING_KEYS.provider),
      readSetting(AI_SETTING_KEYS.model),
      readSetting(AI_SETTING_KEYS.apiKey),
      readSetting(AI_SETTING_KEYS.baseUrl),
      readSetting(AI_SETTING_KEYS.temperature),
      readSetting(AI_SETTING_KEYS.maxTokens),
      readSetting(AI_SETTING_KEYS.demoMode),
      readSetting(AI_SETTING_KEYS.orchestratorEnabled),
      readSetting(AI_SETTING_KEYS.orchestratorIntervalSeconds),
    ]);

  // The environment is the fallback, so a deployment can configure the
  // provider without touching the database.
  const envKey = process.env.ANTHROPIC_API_KEY ?? process.env.OPENAI_API_KEY ?? "";
  const effectiveKey = apiKey && apiKey.trim().length > 0 ? apiKey.trim() : envKey;

  const resolvedProvider: Provider = (provider as Provider) ?? DEFAULT_AI_SETTINGS.provider;
  const providerDefaults =
    resolvedProvider === "anthropic"
      ? { baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5" }
      : { baseUrl: "https://api.openai.com", model: "gpt-4o-mini" };

  const configuredDemoMode =
    demoMode === null
      ? effectiveKey.length === 0
      : demoMode === "true" || demoMode === "1";

  // Hard guard: Force demo mode outside Production environment
  // Even if demoMode is configured as false and API key exists,
  // we never use live models outside Production
  const forceDemoMode = !shouldUseLiveAIModel();
  const effectiveDemoMode = forceDemoMode || configuredDemoMode || effectiveKey.length === 0;

  return {
    provider: resolvedProvider,
    model: model ?? providerDefaults.model,
    hasApiKey: effectiveKey.length > 0,
    apiKeySuffix: effectiveKey.length > 0 ? effectiveKey.slice(-4) : null,
    baseUrl: baseUrl ?? providerDefaults.baseUrl,
    temperature: temperature !== null ? Number(temperature) : DEFAULT_AI_SETTINGS.temperature,
    maxTokens: maxTokens !== null ? Number(maxTokens) : DEFAULT_AI_SETTINGS.maxTokens,
    demoMode: effectiveDemoMode,
    orchestratorEnabled: enabled === "true" || enabled === "1",
    orchestratorIntervalSeconds:
      interval !== null ? Number(interval) : DEFAULT_AI_SETTINGS.orchestratorIntervalSeconds,
  };
}

/**
 * Write the AI configuration.
 *
 * The API key is write-only from the browser's point of view: an empty
 * string leaves the existing key untouched, and the value is never returned.
 */
export async function writeAiSettings(input: {
  provider?: Provider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  demoMode?: boolean;
  orchestratorEnabled?: boolean;
  orchestratorIntervalSeconds?: number;
}): Promise<void> {
  const writes: Array<[string, string, string]> = [];

  if (input.provider !== undefined) {
    writes.push([AI_SETTING_KEYS.provider, input.provider, "ai"]);
  }
  if (input.model !== undefined) {
    writes.push([AI_SETTING_KEYS.model, input.model, "ai"]);
  }
  if (input.baseUrl !== undefined) {
    writes.push([AI_SETTING_KEYS.baseUrl, input.baseUrl, "ai"]);
  }
  if (input.temperature !== undefined) {
    writes.push([AI_SETTING_KEYS.temperature, String(input.temperature), "ai"]);
  }
  if (input.maxTokens !== undefined) {
    writes.push([AI_SETTING_KEYS.maxTokens, String(input.maxTokens), "ai"]);
  }
  if (input.demoMode !== undefined) {
    writes.push([AI_SETTING_KEYS.demoMode, String(input.demoMode), "ai"]);
  }
  if (input.orchestratorEnabled !== undefined) {
    writes.push([AI_SETTING_KEYS.orchestratorEnabled, String(input.orchestratorEnabled), "ai"]);
  }
  if (input.orchestratorIntervalSeconds !== undefined) {
    writes.push([
      AI_SETTING_KEYS.orchestratorIntervalSeconds,
      String(input.orchestratorIntervalSeconds),
      "ai",
    ]);
  }

  // An empty API key means "leave it as it is", so the settings form never
  // has to round-trip the secret.
  if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
    writes.push([AI_SETTING_KEYS.apiKey, input.apiKey.trim(), "ai"]);
  }

  for (const [key, value, category] of writes) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value, category },
      create: { key, value, category },
    });
  }

  logger.info("AI settings updated", { keys: writes.map(([key]) => key) });
}

/** How long one provider HTTP call may run before it is aborted. */
export const DEFAULT_PROVIDER_TIMEOUT_MS = 20_000;

/**
 * How many additional attempts follow the first provider call.
 *
 * A budget of 2 means three attempts in total. Authentication and
 * invalid-request errors are not retried, so they stop after one attempt.
 */
export const DEFAULT_PROVIDER_RETRY_BUDGET = 2;

export type ExecutionMode = "demo" | "live";

export type ModelExecutionStatus = "succeeded" | "failed" | "timed_out";

/**
 * The result of a model call.
 *
 * `executionMode` says whether a live provider or the local reasoner
 * produced the text. A failed live call stays `live` and `failed`. It is
 * never rewritten as a successful demo result.
 */
export interface ModelResponse {
  text: string;
  /** Whether the deterministic local reasoner produced this. */
  demoMode: boolean;
  executionMode: ExecutionMode;
  /** The configured provider, or `local` for the demo reasoner. */
  provider: string;
  /** The model that produced it, when one is known. */
  model: string;
  /** Whether an HTTP request was sent to an external provider. */
  providerContacted: boolean;
  executionStatus: ModelExecutionStatus;
  /** How many provider attempts were made. Demo calls use 0. */
  attempts: number;
  /** Set when the call failed. The caller must treat this as unknown. */
  error?: string;
}

/**
 * The request to a model.
 */
export interface ModelRequest {
  system: string;
  prompt: string;
  /** The employee making the request, for the audit trail. */
  agentName?: string;
}

export interface ModelCallOptions {
  settings: AiSettings;
  /** The server-side credential. An empty string means none is configured. */
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retryBudget?: number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Call the configured model.
 *
 * Settings and the key are read on the server. The returned object never
 * contains the key.
 */
export async function callModel(request: ModelRequest): Promise<ModelResponse> {
  const settings = await readAiSettings();
  const apiKey = await readApiKey();
  return callConfiguredModel(request, { settings, apiKey });
}

/**
 * Run one model call against an already loaded configuration.
 *
 * Tests pass a mock `fetch` here so a live provider is never contacted.
 */
export async function callConfiguredModel(
  request: ModelRequest,
  options: ModelCallOptions,
): Promise<ModelResponse> {
  const { settings } = options;

  // Hard guard: Never use live models outside Production
  const forceDemoMode = !shouldUseLiveAIModel();
  const effectiveDemoMode = forceDemoMode || settings.demoMode;

  if (effectiveDemoMode) {
    return {
      text: await runLocalReasoner(request),
      demoMode: true,
      executionMode: "demo",
      provider: "local",
      model: "local-deterministic-reasoner",
      providerContacted: false,
      executionStatus: "succeeded",
      attempts: 0,
    };
  }

  if (options.apiKey.trim().length === 0) {
    return liveFailure({
      settings,
      message: "Provider credentials are not configured.",
      status: "failed",
      attempts: 0,
      providerContacted: false,
    });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS;
  const retryBudget = options.retryBudget ?? DEFAULT_PROVIDER_RETRY_BUDGET;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  let attempts = 0;
  let last: ProviderRequestError | null = null;

  while (attempts <= retryBudget) {
    attempts += 1;
    try {
      const text = await dispatchProvider(settings, request, options.apiKey, timeoutMs, fetchImpl);
      return {
        text,
        demoMode: false,
        executionMode: "live",
        provider: settings.provider,
        model: settings.model,
        providerContacted: true,
        executionStatus: "succeeded",
        attempts,
      };
    } catch (error) {
      last = asProviderError(error);
      logger.warn("Model call failed", {
        provider: settings.provider,
        model: settings.model,
        status: last.status,
        timedOut: last.timedOut,
        attempt: attempts,
        error: last.message,
      });
      if (last.permanent || attempts > retryBudget) break;
      await sleep(50 * attempts);
    }
  }

  const failure = last ?? new ProviderRequestError("The model call failed.", null, true, false);
  return liveFailure({
    settings,
    message: failure.message,
    status: failure.timedOut ? "timed_out" : "failed",
    attempts,
    providerContacted: true,
  });
}

function liveFailure(input: {
  settings: AiSettings;
  message: string;
  status: ModelExecutionStatus;
  attempts: number;
  providerContacted: boolean;
}): ModelResponse {
  return {
    text: "",
    demoMode: false,
    executionMode: "live",
    provider: input.settings.provider,
    model: input.settings.model,
    providerContacted: input.providerContacted,
    executionStatus: input.status,
    attempts: input.attempts,
    error: input.message,
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

class ProviderRequestError extends Error {
  readonly status: number | null;
  readonly permanent: boolean;
  readonly timedOut: boolean;

  constructor(message: string, status: number | null, permanent: boolean, timedOut: boolean) {
    super(message);
    this.name = "ProviderRequestError";
    this.status = status;
    this.permanent = permanent;
    this.timedOut = timedOut;
  }
}

function asProviderError(error: unknown): ProviderRequestError {
  if (error instanceof ProviderRequestError) return error;
  if (isTimeoutError(error)) {
    return new ProviderRequestError("The provider request timed out.", null, false, true);
  }
  const message = error instanceof Error ? error.message : "The model call failed.";
  return new ProviderRequestError(message, null, false, false);
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404, 409, 422]);

function dispatchProvider(
  settings: AiSettings,
  request: ModelRequest,
  apiKey: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  if (settings.provider === "anthropic") {
    return callAnthropic(settings, request, apiKey, timeoutMs, fetchImpl);
  }
  return callOpenAiCompatible(settings, request, apiKey, timeoutMs, fetchImpl);
}

/**
 * Read the API key on the server. This never leaves the server.
 */
async function readApiKey(): Promise<string> {
  const stored = await readSetting(AI_SETTING_KEYS.apiKey);

  if (stored && stored.trim().length > 0) return stored.trim();

  return (process.env.ANTHROPIC_API_KEY ?? process.env.OPENAI_API_KEY ?? "").trim();
}

/**
 * Call the Anthropic Messages API.
 */
async function callAnthropic(
  settings: AiSettings,
  request: ModelRequest,
  apiKey: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  const payload = await postJson(
    `${settings.baseUrl ?? "https://api.anthropic.com"}/v1/messages`,
    {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    {
      model: settings.model,
      max_tokens: settings.maxTokens,
      temperature: settings.temperature,
      system: request.system,
      messages: [{ role: "user", content: request.prompt }],
    },
    timeoutMs,
    fetchImpl,
  );

  const content = (payload as { content?: Array<{ type?: string; text?: string }> }).content;
  if (!Array.isArray(content)) {
    throw new ProviderRequestError("The provider response was malformed.", null, true, false);
  }
  const text = content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("")
    .trim();
  if (text.length === 0) {
    throw new ProviderRequestError("The provider returned an empty response.", null, true, false);
  }
  return text;
}

/**
 * Call any OpenAI-compatible chat completions endpoint.
 */
async function callOpenAiCompatible(
  settings: AiSettings,
  request: ModelRequest,
  apiKey: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  const payload = await postJson(
    `${settings.baseUrl ?? "https://api.openai.com"}/v1/chat/completions`,
    {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    {
      model: settings.model,
      max_tokens: settings.maxTokens,
      temperature: settings.temperature,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.prompt },
      ],
    },
    timeoutMs,
    fetchImpl,
  );

  const choices = (payload as { choices?: Array<{ message?: { content?: string } }> }).choices;
  if (!Array.isArray(choices)) {
    throw new ProviderRequestError("The provider response was malformed.", null, true, false);
  }
  const text = (choices[0]?.message?.content ?? "").trim();
  if (text.length === 0) {
    throw new ProviderRequestError("The provider returned an empty response.", null, true, false);
  }
  return text;
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new ProviderRequestError("The provider request timed out.", null, false, true);
    }
    throw new ProviderRequestError("The provider request failed.", null, false, false);
  }

  if (!response.ok) {
    const permanent = PERMANENT_HTTP_STATUSES.has(response.status);
    throw new ProviderRequestError(
      `The provider returned ${response.status}.`,
      response.status,
      permanent,
      false,
    );
  }

  try {
    return await response.json();
  } catch {
    throw new ProviderRequestError("The provider response was malformed.", null, true, false);
  }
}

/**
 * The deterministic local reasoner.
 *
 * When no provider is configured, this stands in for the model. It does not
 * pretend to be an AI: it inspects the request, extracts the task type, and
 * states plainly what it would do and what information is missing.
 *
 * The output is a genuine analysis of the request — never a fabricated
 * business result, never an invented order or payment.
 */
async function runLocalReasoner(request: ModelRequest): Promise<string> {
  const prompt = request.prompt;
  const lowered = prompt.toLowerCase();

  const signals: string[] = [];

  if (lowered.includes("order")) signals.push("order state");
  if (lowered.includes("payment") || lowered.includes("transaction")) signals.push("payment");
  if (lowered.includes("supplier") || lowered.includes("product")) signals.push("supplier catalogue");
  if (lowered.includes("deliver") || lowered.includes("code")) signals.push("delivery");
  if (lowered.includes("refund")) signals.push("refund");

  const agent = request.agentName ? ` for ${request.agentName}` : "";

  return [
    `[DEMO MODE — no model provider is configured, so no language model was called.]`,
    ``,
    `A deterministic local reasoner handled this request${agent}.`,
    ``,
    `Request summary: ${prompt.split("\n")[0]?.slice(0, 200) ?? "(empty)"}`,
    ``,
    signals.length > 0
      ? `Relevant business areas detected: ${signals.join(", ")}.`
      : `No specific business area was detected in the request.`,
    ``,
    `This agent did not perform any action. In DEMO MODE the agents plan and`,
    `explain, but the human-assisted workflows — the approvals, the supplier`,
    `purchase, the payment and the delivery — still require a person to act,`,
    `and every such action is recorded in the audit log.`,
    ``,
    `Configure a model provider in Settings → AI to enable real model calls.`,
  ].join("\n");
}
