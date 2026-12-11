/**
 * Plan definitions and entitlements (docs/PRD.md §Monetization). Prices are untested hypotheses (session 9: set from
 * official model prices so the worst case stays profitable, see docs/PRICING.md) and
 * no payment provider is integrated. Code checks entitlements by key, never by plan name, so plan
 * changes never require edits outside this file.
 */
export type EntitlementKey =
  | "activeProjects"
  | "aiMessagesPerMonth"
  | "membersPerOrganization"
  /** Private knowledge documents an organization can keep (RAG-05). Proposed defaults: confirm before launch. */
  | "privateDocuments";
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
    limits: { activeProjects: 3, aiMessagesPerMonth: 50, membersPerOrganization: 1, privateDocuments: 5 },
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
    priceHypothesis: "$29 / month",
    limits: { activeProjects: 25, aiMessagesPerMonth: 600, membersPerOrganization: 1, privateDocuments: 50 },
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
    priceHypothesis: "$149 / month",
    limits: {
      activeProjects: 200,
      aiMessagesPerMonth: 3000,
      membersPerOrganization: 25,
      privateDocuments: 500,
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
