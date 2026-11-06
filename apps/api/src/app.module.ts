import { Module, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ENV, loadEnv } from "./config/env";
import { RequestContextMiddleware } from "./core/context/request-context.middleware";
import { CsrfGuard } from "./core/http/csrf.guard";
import { ErrorFilter } from "./core/http/error.filter";
import { PrismaModule } from "./core/prisma/prisma.service";
import { AccessController } from "./modules/access/access.controller";
import { AccessService } from "./modules/access/access.service";
import { EmployeesService } from "./modules/access/employees.service";
import { RolesService } from "./modules/access/roles.service";
import { AuditController } from "./modules/audit/audit.controller";
import { AuditService } from "./modules/audit/audit.service";
import { AuthController } from "./modules/auth/auth.controller";
import { AuthGuard } from "./modules/auth/auth.guard";
import { AuthService } from "./modules/auth/auth.service";
import { SessionService } from "./modules/auth/session.service";
import { BusinessController } from "./modules/business/business.controller";
import { BusinessService } from "./modules/business/business.service";
import { SetupController } from "./modules/setup/setup.controller";
import { SetupService } from "./modules/setup/setup.service";
import { SystemController } from "./modules/system/system.controller";
import { CatalogueController } from "./modules/catalogue/catalogue.controller";
import { SettingsController } from "./modules/settings/settings.controller";
import { SettingsService } from "./modules/settings/settings.service";
import { CatalogueRepo } from "./modules/catalogue/catalogue.repo";
import { PriceListsController } from "./modules/catalogue/price-lists.controller";
import { DiscountsController } from "./modules/catalogue/discounts.controller";
import { DiscountsService } from "./modules/catalogue/discounts.service";
import { CouponsController } from "./modules/catalogue/coupons.controller";
import { CouponsService } from "./modules/catalogue/coupons.service";
import { PriceListsService } from "./modules/catalogue/price-lists.service";
import { CategoriesService } from "./modules/catalogue/categories.service";
import { ItemsService } from "./modules/catalogue/items.service";
import { LookupsService } from "./modules/catalogue/lookups.service";
import { RatesController } from "./modules/rates/rates.controller";
import { RatesService } from "./modules/rates/rates.service";
import { StockController } from "./modules/stock/stock.controller";
import { CashController } from "./modules/cash/cash.controller";
import { CashLedger } from "./modules/cash/cash.ledger";
import { CashService } from "./modules/cash/cash.service";
import { FinanceController } from "./modules/cash/finance.controller";
import { FinanceService } from "./modules/cash/finance.service";
import { SalesController } from "./modules/sales/sales.controller";
import { SalesService } from "./modules/sales/sales.service";
import { ReturnsService } from "./modules/sales/returns.service";
import { ReportsController } from "./modules/reports/reports.controller";
import { ReportsService } from "./modules/reports/reports.service";
import { StockLedger } from "./modules/stock/stock.ledger";
import { StockService } from "./modules/stock/stock.service";
import { TrackingGateway } from "./modules/vans/tracking.gateway";
import { TrackingHub } from "./modules/vans/tracking.hub";
import { VansController } from "./modules/vans/vans.controller";
import { VansService } from "./modules/vans/vans.service";
import { CustomersController } from "./modules/customers/customers.controller";
import { CustomersService } from "./modules/customers/customers.service";
import { DebtLedger } from "./modules/customers/debt.ledger";
import { DocumentsController } from "./modules/sales/documents.controller";
import { DocumentsService } from "./modules/sales/documents.service";
import { SupplierLedger } from "./modules/suppliers/supplier.ledger";
import { SuppliersController } from "./modules/suppliers/suppliers.controller";
import { PurchaseReturnsController } from "./modules/suppliers/purchase-returns.controller";
import { PurchaseOrdersController } from "./modules/suppliers/purchase-orders.controller";
import { PurchaseOrdersService } from "./modules/suppliers/purchase-orders.service";
import { PurchaseReturnsService } from "./modules/suppliers/purchase-returns.service";
import { SuppliersService } from "./modules/suppliers/suppliers.service";
import { PushController } from "./modules/push/push.controller";
import { PushService } from "./modules/push/push.service";

@Module({
  imports: [
    PrismaModule,
    // general request ceiling per client; sensitive routes set their own tighter limits
    ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 300 }]),
  ],
  controllers: [SettingsController, SetupController, AuthController, AccessController, BusinessController, AuditController, SystemController, CatalogueController, RatesController, StockController, CashController, FinanceController, SalesController, ReportsController, VansController, CustomersController, SuppliersController, PurchaseReturnsController, PurchaseOrdersController, PriceListsController, DiscountsController, CouponsController, DocumentsController, PushController],
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    AuditService,
    SessionService,
    AccessService,
    AuthService,
    SetupService,
    RolesService,
    EmployeesService,
    BusinessService,
    CatalogueRepo,
    CategoriesService,
    ItemsService,
    LookupsService,
    SettingsService,
    RatesService,
    StockLedger,
    StockService,
    CashLedger,
    CashService,
    FinanceService,
    SalesService,
    ReturnsService,
    ReportsService,
    TrackingHub,
    VansService,
    TrackingGateway,
    PushService,
    DebtLedger,
    CustomersService,
    SupplierLedger,
    SuppliersService,
    PurchaseReturnsService,
    PurchaseOrdersService,
    PriceListsService,
    DiscountsService,
    CouponsService,
    DocumentsService,
    // order matters: rate limit → CSRF → authentication & permissions
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes("*");
  }
}
