import type { MembershipRoleValue } from "@/server/db/schema";

/** RBAC foundation. Advanced/custom roles are an Enterprise roadmap item (Milestone 8+). */
export const ACTIONS = [
  "org:read",
  "org:update",
  "project:read",
  "project:create",
  "project:update",
  "project:archive",
] as const;
export type Action = (typeof ACTIONS)[number];

const MATRIX: Record<Action, readonly MembershipRoleValue[]> = {
  "org:read": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "org:update": ["OWNER", "ADMIN"],
  "project:read": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "project:create": ["OWNER", "ADMIN", "MEMBER"],
  "project:update": ["OWNER", "ADMIN", "MEMBER"],
  "project:archive": ["OWNER", "ADMIN"],
};

export function can(role: MembershipRoleValue, action: Action): boolean {
  return MATRIX[action].includes(role);
}
