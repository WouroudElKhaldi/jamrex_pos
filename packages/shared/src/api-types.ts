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

// ───────────── Catalogue ─────────────

export interface CategoryDto {
  id: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  active: boolean;
  itemCount: number;
}

export interface PackDto {
  id: string;
  kind: "UNIT" | "CARTON" | "OTHER";
  nameAr: string;
  nameEn: string;
  qtyBase: number;
  active: boolean;
  barcodes: string[];
  /** current retail price in base minor units; null = no price yet */
  price: number | null;
}

export interface ItemDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sizeAr: string;
  sizeEn: string;
  variantAr: string;
  variantEn: string;
  categoryId: string | null;
  imageUrl: string | null;
  active: boolean;
  trackStock: boolean;
  lowStockLevel: number | null;
  bundleMode: "PREPACKED" | "ASSEMBLED" | null;
  namesLocked: boolean;
  packs: PackDto[];
  /** cost of one base unit in milli-minor units; omitted unless the viewer may see costs */
  costMilli?: number | null;
}

/** What a scan resolves to: the item, the pack (bottle or carton) and its price. */
export interface ScanResultDto {
  item: ItemDto;
  pack: PackDto;
}

export interface PriceHistoryDto {
  id: string;
  packId: string;
  amount: number | null;
  actorName: string;
  source: string;
  reason: string;
  at: string;
}

// ───────────── Rates ─────────────

export interface RateDto {
  id: string;
  currencyCode: string;
  perBaseMajor: number;
  kind: "SET" | "CONFIRM";
  actorName: string;
  note: string;
  at: string;
}

export interface RateStatusDto {
  /** newest rate per non-base currency (null = never set) */
  current: Record<string, RateDto | null>;
  /** true when every non-base currency was set or confirmed today (branch time zone) */
  confirmedToday: boolean;
}

export interface LocationDto {
  id: string;
  branchId: string;
  kind: "BACKROOM" | "FLOOR" | "VAN" | "OTHER";
  nameAr: string;
  nameEn: string;
  isSalesDefault: boolean;
  active: boolean;
}
