// Role -> permission matrix. Enforced server-side; the frontend only mirrors it for UX.
export const PERMISSIONS = [
  "users.manage", "vocabulary.manage", "audit.read", "system.read",
  "submissions.review", "participants.read", "participants.write",
  "analytics.read", "jobs.trigger", "genetics.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type RoleName = "SUPER_ADMIN" | "ADMIN" | "RESEARCHER";

export const ROLE_PERMISSIONS: Record<RoleName, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  ADMIN: ["audit.read", "submissions.review", "participants.read", "participants.write", "analytics.read", "jobs.trigger", "genetics.read"],
  RESEARCHER: ["participants.read", "analytics.read", "genetics.read"],
};
export const can = (role: string, perm: Permission) => (ROLE_PERMISSIONS as Record<string, readonly Permission[]>)[role]?.includes(perm) ?? false;
