"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

interface AiSettingsView {
  provider: string;
  model: string;
  hasApiKey: boolean;
  apiKeySuffix: string | null;
  baseUrl: string | null;
  temperature: number;
  maxTokens: number;
  demoMode: boolean;
  orchestratorEnabled: boolean;
  orchestratorIntervalSeconds: number;
}

const PROVIDER_OPTIONS = [
  { value: "anthropic", label: "Anthropic Messages API" },
  { value: "openai_compatible", label: "OpenAI-compatible endpoint" },
];

const MODEL_OPTIONS = [
  { value: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { value: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { value: "gpt-4o-mini", label: "GPT-4o mini (OpenAI-compatible)" },
  { value: "llama3.1", label: "Llama 3.1 (local, OpenAI-compatible)" },
];

/**
 * The AI settings panel.
 *
 * The API key is write-only. The server never sends it back, and the field
 * is left blank with a masked indicator showing whether a key is stored. The
 * key is only ever transmitted over the same authenticated, CSRF-protected
 * session that protects every other write.
 */
export function AiSettingsPanel({ settings }: { settings: AiSettingsView }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const t = useTranslation();
  const adminFetch = useAdminFetch();

  const [provider, setProvider] = useState(settings.provider);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl ?? "");
  const [temperature, setTemperature] = useState(String(settings.temperature));
  const [maxTokens, setMaxTokens] = useState(String(settings.maxTokens));
  const [demoMode, setDemoMode] = useState(settings.demoMode);
  const [orchestratorEnabled, setOrchestratorEnabled] = useState(settings.orchestratorEnabled);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);

    try {
      const response = await adminFetch("/api/settings/ai", {
        method: "POST",
        body: JSON.stringify({
          provider,
          model,
          apiKey: apiKey || undefined,
          baseUrl: baseUrl || undefined,
          temperature: Number(temperature),
          maxTokens: Number(maxTokens),
          demoMode,
          orchestratorEnabled,
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("ai.notSaved"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        return;
      }

      setApiKey("");
      push({ tone: "success", title: t("ai.saved") });
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="nx-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
            {t("settings.aiTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">{t("settings.aiStored")}</p>
        </div>
        <StatusBadge tone={settings.demoMode ? "warning" : "success"} dot>
          {settings.demoMode ? t("settings.demo") : t("settings.live")}
        </StatusBadge>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div>
          <label className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]">
            {t("ai.provider")}
          </label>
          <Select
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
            options={PROVIDER_OPTIONS.map((option) =>
              option.value === "openai_compatible"
                ? { ...option, label: t("ai.provider.openaiCompatible") }
                : option,
            )}
            className="mt-1.5"
          />
        </div>

        <div>
          <label className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]">
            {t("ai.model")}
          </label>
          <Select
            value={model}
            onChange={(event) => setModel(event.target.value)}
            options={MODEL_OPTIONS}
            className="mt-1.5"
          />
        </div>

        <div>
          <label
            htmlFor="ai-api-key"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("ai.apiKey")}
          </label>
          <Input
            id="ai-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={
              settings.hasApiKey
                ? t("ai.keyStored", { suffix: settings.apiKeySuffix ?? "" })
                : t("ai.notSet")
            }
            className="mt-1.5"
          />
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
            {t("ai.keyHint")}
          </p>
        </div>

        <div>
          <label
            htmlFor="ai-base-url"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("ai.baseUrl")}
          </label>
          <Input
            id="ai-base-url"
            type="text"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://api.anthropic.com"
            className="mt-1.5"
          />
        </div>

        <div>
          <label
            htmlFor="ai-temperature"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("ai.temperature")}
          </label>
          <Input
            id="ai-temperature"
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={temperature}
            onChange={(event) => setTemperature(event.target.value)}
            className="mt-1.5"
          />
        </div>

        <div>
          <label
            htmlFor="ai-max-tokens"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("ai.maxTokens")}
          </label>
          <Input
            id="ai-max-tokens"
            type="number"
            min={256}
            max={32000}
            step={256}
            value={maxTokens}
            onChange={(event) => setMaxTokens(event.target.value)}
            className="mt-1.5"
          />
        </div>
      </div>

      <div className="mt-5 space-y-3 border-t border-[var(--nx-border-subtle)] pt-4">
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={demoMode}
            onChange={(event) => setDemoMode(event.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-[0.8125rem] text-[var(--nx-text)]">
              {t("settings.demo")}
            </span>
            <span className="block text-xs text-[var(--nx-text-muted)]">{t("settings.demoHint")}</span>
          </span>
        </label>

        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={orchestratorEnabled}
            onChange={(event) => setOrchestratorEnabled(event.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-[0.8125rem] text-[var(--nx-text)]">
              {t("ai.orchestrator")}
            </span>
            <span className="block text-xs text-[var(--nx-text-muted)]">
              {t("ai.orchestratorHint")}
            </span>
          </span>
        </label>
      </div>

      <div className="mt-5 flex justify-end">
        <Button type="button" variant="primary" loading={saving} onClick={save}>
          {t("ai.save")}
        </Button>
      </div>
    </section>
  );
}
