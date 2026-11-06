import { SetMetadata } from "@nestjs/common";
import type { PermissionKey } from "@pos/shared";

export const IS_PUBLIC = "auth:public";
export const REQUIRED_PERMISSIONS = "auth:permissions";
export const ANY_PERMISSION = "auth:any-permission";
export const ALLOW_PASSWORD_CHANGE_PENDING = "auth:allow-pending";

/** Route needs no session (setup status, sign-in). Everything else is protected by default. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route needs every listed permission in the current branch. */
export const RequirePermission = (...keys: PermissionKey[]) => SetMetadata(REQUIRED_PERMISSIONS, keys);

/** Route needs at least one of the listed permissions in the current branch. */
export const RequireAnyPermission = (...keys: PermissionKey[]) => SetMetadata(ANY_PERMISSION, keys);

/** Route stays reachable while the user still has to change their password (me, change-password, sign-out). */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);
