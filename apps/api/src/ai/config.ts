import { PROVIDER_IDS, type ProviderId } from "./types";

export const AGENT_ROLES = ["analyst", "architect", "reviewer", "explainer"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export type ProviderConfig = {
  id: Exclude<ProviderId, "fixture">;
  label: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
};

export type AiConfig = {
  enabled: boolean;
  providers: ProviderConfig[];
  /** Ordered provider preference per role; the first configured one runs, the rest are fallbacks. */
  roles: Record<AgentRole, ProviderId[]>;
  timeoutMs: number;
};

const list = (v: string | undefined, fallback: ProviderId[]): ProviderId[] => {
  if (!v) return fallback;
  const ids = v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const id of ids)
    if (!PROVIDER_IDS.includes(id as ProviderId))
      throw new Error(`Unknown AI provider "${id}" in role config`);
  return ids as ProviderId[];
};

/**
 * Reads AI configuration from env (ADR-0013). Models are never defaulted: a provider is only usable when both
 * its key and its model id are set, so Atlas never silently calls a model you did not choose.
 */
export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const providers: ProviderConfig[] = [
    {
      id: "anthropic",
      label: "Anthropic Claude",
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ANTHROPIC_MODEL,
      baseUrl: env.ANTHROPIC_BASE_URL_OVERRIDE,
    },
    {
      id: "openai",
      label: "OpenAI",
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      baseUrl: env.OPENAI_BASE_URL,
    },
    {
      id: "gemini",
      label: "Google Gemini",
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      baseUrl: env.GEMINI_BASE_URL,
    },
    {
      id: "xai",
      label: "xAI Grok",
      apiKey: env.XAI_API_KEY,
      model: env.XAI_MODEL,
      baseUrl: env.XAI_BASE_URL,
    },
  ];
  const all: ProviderId[] = ["anthropic", "openai", "gemini", "xai"];
  return {
    enabled: env.ATLAS_AI_ENABLED !== "false",
    providers,
    roles: {
      analyst: list(env.ATLAS_AI_ANALYST, ["anthropic", "openai", "gemini", "xai"]),
      architect: list(env.ATLAS_AI_ARCHITECTS, all),
      reviewer: list(env.ATLAS_AI_REVIEWER, ["openai", "gemini", "anthropic", "xai"]),
      explainer: list(env.ATLAS_AI_EXPLAINER, ["anthropic", "openai", "gemini", "xai"]),
    },
    timeoutMs: Number(env.ATLAS_AI_TIMEOUT_MS ?? 60_000),
  };
}
