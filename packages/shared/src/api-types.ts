import type { EffectivePermissions } from "./permissions/resolve.js";
import type { Scope } from "./permissions/catalogue.js";

/** Response shapes shared by the API and the web app. */

export interface SetupStatus {
  setUp: boolean;
}

export interface BranchDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
  phone: string;
  active: boolean;
}

export interface CurrencyDto {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  minorUnits: number;
  roundingStep: number;
  isBase: boolean;
  active: boolean;
}

export interface BusinessDto {
  nameAr: string;
  nameEn: string;
  brandColor: string;
  baseCurrency: string;
  defaultLocale: "ar" | "en";
  digits: "latn" | "arab";
}

export interface MeDto {
  id: string;
  displayName: string;
  username: string;
  isOwner: boolean;
  locale: "ar" | "en" | null;
  mustChangePassword: boolean;
  branchId: string | null;
  branches: BranchDto[];
  permissions: EffectivePermissions;
  business: BusinessDto;
}

export interface RolePermissionDto {
  key: string;
  limit: number | null;
  scope: Scope;
}

export interface RoleDto {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  template: string | null;
  active: boolean;
  permissions: RolePermissionDto[];
  employeeCount: number;
}

export interface EmployeeDto {
  id: string;
  displayName: string;
  username: string;
  email: string | null;
  isOwner: boolean;
  active: boolean;
  locked: boolean;
  roles: { roleId: string; branchId: string | null }[];
  overrides: { key: string; effect: "GRANT" | "DENY"; limit: number | null; scope: Scope }[];
  lastSeenAt: string | null;
  createdAt: string;
}

export interface SessionDto {
  id: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface AuditEventDto {
  id: string;
  at: string;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
