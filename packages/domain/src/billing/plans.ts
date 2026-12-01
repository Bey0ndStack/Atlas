/**
 * Plan definitions and entitlements (docs/PRD.md §Monetization). Prices are untested hypotheses and
 * no payment provider is integrated. Code checks entitlements by key, never by plan name, so plan
 * changes never require edits outside this file.
 */
export type EntitlementKey =
  | "activeProjects"
  | "aiMessagesPerMonth"
  | "membersPerOrganization"
  /** Private knowledge documents (pasted, uploaded or URL) stored per organization; platform sources do not count. */
  | "privateDocuments"
  /**
   * Characters sent to a hosted embedding provider per calendar month (UTC): document ingestion and search queries.
   * Characters, not tokens, because not every provider reports tokens. The local embedder is free and not counted.
   */
  | "embeddingCharactersPerMonth";
export type FeatureKey = "terraformExport" | "costAnalysis" | "gitIntegrations" | "customPolicies" | "sso";

export type PlanDefinition = {
  key: string;
  name: string;
  /** Display-only hypothesis, e.g. "$19–29 / month". */
  priceHypothesis: string;
  limits: Record<EntitlementKey, number | null>; // null = unlimited
  features: Record<FeatureKey, boolean>;
};

export const PLANS: Record<string, PlanDefinition> = {
  community: {
    key: "community",
    name: "Community",
    priceHypothesis: "Free",
    limits: {
      activeProjects: 3,
      aiMessagesPerMonth: 50,
      membersPerOrganization: 1,
      privateDocuments: 10,
      embeddingCharactersPerMonth: 2_000_000,
    },
    features: {
      terraformExport: true,
      costAnalysis: false,
      gitIntegrations: false,
      customPolicies: false,
      sso: false,
    },
  },
  pro: {
    key: "pro",
    name: "Pro",
    priceHypothesis: "$19–29 / month",
    limits: {
      activeProjects: 25,
      aiMessagesPerMonth: 1000,
      membersPerOrganization: 1,
      privateDocuments: 100,
      embeddingCharactersPerMonth: 20_000_000,
    },
    features: {
      terraformExport: true,
      costAnalysis: true,
      gitIntegrations: false,
      customPolicies: false,
      sso: false,
    },
  },
  team: {
    key: "team",
    name: "Team",
    priceHypothesis: "$99–249 / month",
    limits: {
      activeProjects: 200,
      aiMessagesPerMonth: 10000,
      membersPerOrganization: 25,
      privateDocuments: 1000,
      embeddingCharactersPerMonth: 200_000_000,
    },
    features: {
      terraformExport: true,
      costAnalysis: true,
      gitIntegrations: true,
      customPolicies: true,
      sso: false,
    },
  },
  enterprise: {
    key: "enterprise",
    name: "Enterprise",
    priceHypothesis: "Custom",
    limits: {
      activeProjects: null,
      aiMessagesPerMonth: null,
      membersPerOrganization: null,
      privateDocuments: null,
      embeddingCharactersPerMonth: null,
    },
    features: {
      terraformExport: true,
      costAnalysis: true,
      gitIntegrations: true,
      customPolicies: true,
      sso: true,
    },
  },
};

export function getPlan(planKey: string): PlanDefinition {
  return PLANS[planKey] ?? PLANS.community!;
}

export function limitFor(planKey: string, key: EntitlementKey): number | null {
  return getPlan(planKey).limits[key];
}

export function isWithinLimit(planKey: string, key: EntitlementKey, currentUsage: number): boolean {
  const limit = limitFor(planKey, key);
  return limit === null || currentUsage < limit;
}
