/** RBAC permission matrix shared by web and API (ADR-0012). Advanced/custom roles are an Enterprise item. */
export const ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  "org:read",
  "org:update",
  "project:read",
  "project:create",
  "project:update",
  "project:archive",
] as const;
export type Action = (typeof ACTIONS)[number];

const MATRIX: Record<Action, readonly Role[]> = {
  "org:read": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "org:update": ["OWNER", "ADMIN"],
  "project:read": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "project:create": ["OWNER", "ADMIN", "MEMBER"],
  "project:update": ["OWNER", "ADMIN", "MEMBER"],
  "project:archive": ["OWNER", "ADMIN"],
};

export function can(role: Role, action: Action): boolean {
  return MATRIX[action].includes(role);
}
