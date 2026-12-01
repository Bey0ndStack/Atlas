// Plan definitions are shared with the NestJS API via @atlas/domain (ADR-0009, ADR-0012).
export {
  getPlan,
  isWithinLimit,
  limitFor,
  PLANS,
  type EntitlementKey,
  type FeatureKey,
  type PlanDefinition,
} from "@atlas/domain";
