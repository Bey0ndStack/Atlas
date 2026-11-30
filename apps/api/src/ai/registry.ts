import { AnthropicProvider } from "./providers/anthropic";
import { GeminiProvider } from "./providers/gemini";
import { OpenAiCompatibleProvider } from "./providers/openai-compatible";
import type { AiConfig, AgentRole, ProviderConfig } from "./config";
import type { LlmProvider, ProviderId } from "./types";

export type ProviderStatus = {
  id: ProviderId;
  label: string;
  configured: boolean;
  /** Why it is unavailable — never includes secrets. */
  reason?: "missing_api_key" | "missing_model" | "ai_disabled";
  model?: string;
  roles: AgentRole[];
};

function build(cfg: ProviderConfig, fetchImpl?: typeof fetch): LlmProvider {
  switch (cfg.id) {
    case "anthropic":
      return new AnthropicProvider(cfg.apiKey!, cfg.model!, cfg.baseUrl, fetchImpl);
    case "openai":
      return new OpenAiCompatibleProvider(
        "openai",
        cfg.apiKey!,
        cfg.model!,
        cfg.baseUrl ?? "https://api.openai.com",
        fetchImpl,
      );
    case "xai":
      return new OpenAiCompatibleProvider(
        "xai",
        cfg.apiKey!,
        cfg.model!,
        cfg.baseUrl ?? "https://api.x.ai",
        fetchImpl,
      );
    case "gemini":
      return new GeminiProvider(cfg.apiKey!, cfg.model!, cfg.baseUrl, fetchImpl);
  }
}

/** Holds the providers that are actually usable and reports the rest honestly (AI-01). */
export class ProviderRegistry {
  private readonly providers = new Map<ProviderId, LlmProvider>();

  constructor(
    readonly config: AiConfig,
    extra: LlmProvider[] = [],
    fetchImpl?: typeof fetch,
  ) {
    if (config.enabled) {
      for (const p of config.providers)
        if (p.apiKey && p.model) this.providers.set(p.id, build(p, fetchImpl));
    }
    for (const p of extra) this.providers.set(p.id, p);
  }

  get(id: ProviderId): LlmProvider | undefined {
    return this.providers.get(id);
  }

  /** Configured providers for a role, in preference order. */
  forRole(role: AgentRole): LlmProvider[] {
    const order = [
      ...this.config.roles[role],
      ...(this.providers.has("fixture") ? (["fixture"] as const) : []),
    ];
    return [...new Set(order)]
      .map((id) => this.providers.get(id))
      .filter((p): p is LlmProvider => Boolean(p));
  }

  status(): ProviderStatus[] {
    return this.config.providers.map((p) => {
      const roles = (Object.keys(this.config.roles) as AgentRole[]).filter((r) =>
        this.config.roles[r].includes(p.id),
      );
      const configured = this.providers.has(p.id);
      const reason: ProviderStatus["reason"] = !this.config.enabled
        ? "ai_disabled"
        : !p.apiKey
          ? "missing_api_key"
          : !p.model
            ? "missing_model"
            : undefined;
      return {
        id: p.id,
        label: p.label,
        configured,
        ...(configured ? { model: p.model } : { reason }),
        roles,
      };
    });
  }
}
