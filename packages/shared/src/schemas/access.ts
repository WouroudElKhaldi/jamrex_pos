import { z } from "zod";
import { PERMISSION_KEYS, SCOPES } from "../permissions/catalogue.js";
import { id, optionalText, password, text, username } from "./common.js";

export const permissionKey = z.enum(PERMISSION_KEYS);
export const scope = z.enum(SCOPES);

/** Limits are whole numbers in the permission's unit; capped well inside Number.MAX_SAFE_INTEGER. */
export const limit = z.number().int().min(0).max(1e13).nullable();

// ── Auth ──
export const loginInput = z.object({
  username,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginInput>;

export const changePasswordInput = z
  .object({ current: z.string().min(1).max(128), next: password })
  .refine((v) => v.current !== v.next, { message: "password_unchanged", path: ["next"] });
export type ChangePasswordInput = z.infer<typeof changePasswordInput>;

// ── Roles ──
export const rolePermissionInput = z.object({
  key: permissionKey,
  limit: limit.default(null),
  scope: scope.default("BRANCH"),
});

export const roleInput = z
  .object({
    nameAr: text(60),
    nameEn: text(60),
    descriptionAr: optionalText(200),
    descriptionEn: optionalText(200),
    active: z.boolean().default(true),
    permissions: z.array(rolePermissionInput).max(500),
  })
  .refine((r) => new Set(r.permissions.map((p) => p.key)).size === r.permissions.length, {
    message: "duplicate_permission",
    path: ["permissions"],
  });
export type RoleInput = z.infer<typeof roleInput>;

// ── Employees ──
export const employeeRoleInput = z.object({ roleId: id, branchId: id.nullable() });

export const overrideInput = z.object({
  key: permissionKey,
  effect: z.enum(["GRANT", "DENY"]),
  limit: limit.default(null),
  scope: scope.default("BRANCH"),
});

const employeeBase = {
  displayName: text(80),
  username,
  email: z.string().trim().toLowerCase().email().max(120).nullable().default(null),
  active: z.boolean().default(true),
  roles: z.array(employeeRoleInput).max(50),
  overrides: z.array(overrideInput).max(200).default([]),
};

export const employeeCreateInput = z.object({ ...employeeBase, password });
export type EmployeeCreateInput = z.infer<typeof employeeCreateInput>;

export const employeeUpdateInput = z.object(employeeBase);
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateInput>;

/** An admin setting a new password for someone; they must change it on next sign-in. */
export const resetPasswordInput = z.object({ password });
export type ResetPasswordInput = z.infer<typeof resetPasswordInput>;
