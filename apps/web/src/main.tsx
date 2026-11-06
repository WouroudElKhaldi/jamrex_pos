import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./styles.css";
import "./app/theme";
import { ApiFailure } from "./lib/api";
import { I18nProvider } from "./i18n/i18n";
import { ToastProvider } from "./ui/toast";
import { AppShell } from "./app/AppShell";
import { AuthGate, RequirePermission, SetupGate } from "./app/gates";
import { SetupWizard } from "./features/setup/SetupWizard";
import { LoginPage } from "./features/auth/LoginPage";
import { ChangePasswordPage } from "./features/auth/ChangePasswordPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { StaffPage } from "./features/access/StaffPage";
import { RolesPage } from "./features/access/RolesPage";
import { BranchesPage, BusinessSettingsPage, CurrenciesPage } from "./features/settings/SettingsPages";
import { AuditPage } from "./features/audit/AuditPage";
import { AccountPage } from "./features/account/AccountPage";
import { ProductsPage } from "./features/products/ProductsPage";
import { RatesPage } from "./features/rates/RatesPage";
import { InventoryPage } from "./features/inventory/InventoryPage";
import { CashPage } from "./features/cash/CashPage";
import { PaymentsPage } from "./features/payments/PaymentsPage";
import { SellPage } from "./features/sell/SellPage";
import { SalesPage } from "./features/sales/SalesPage";
import { DayReportPage } from "./features/reports/DayReportPage";
import { AdjustmentsPage, CountsPage, ReceiptsPage, TransfersPage } from "./features/inventory/StockPages";
import { CategoriesPage, SubCategoriesPage } from "./features/products/CategoriesPage";
import { AttributesPage, BrandsPage, UnitsPage } from "./features/products/LookupPages";
import { LocationsPage } from "./features/settings/LocationsPage";
import { DevicesPage } from "./features/settings/DevicesPage";
import { AppearancePage, PrefixesPage, ReceiptSettingsPage, TaxesPage } from "./features/settings/DocumentSettingsPages";
import { MarginPage } from "./features/reports/MarginPage";
import { CrashPage, NotFoundPage, OfflineBar } from "./app/StatusPages";
import { ReturnsPage } from "./features/sales/ReturnsPage";
import { FinanceCategoriesPage } from "./features/finance/CategoriesPage";
import { IncomePage } from "./features/finance/IncomePage";
import { MoneyTransfersPage } from "./features/finance/TransfersPage";
import { AccountsPage } from "./features/finance/AccountsPage";
import { StatementPage } from "./features/finance/StatementPage";
import { LabelsPage } from "./features/labels/LabelsPage";
import { SalesByItemPage } from "./features/reports/SalesByItemPage";
import { SalesByLocationPage } from "./features/reports/SalesByLocationPage";
import { BestSellersPage } from "./features/reports/BestSellersPage";
import { StockHistoryPage } from "./features/reports/StockHistoryPage";
import { TripPage } from "./features/vans/TripPage";
import { VanMapPage } from "./features/vans/VanMapPage";
import { VansPage } from "./features/vans/VansPage";
import { TripPathPage } from "./features/vans/TripPathPage";
import { CustomersPage } from "./features/customers/CustomersPage";
import { CustomerPage } from "./features/customers/CustomerPage";
import { ReceivablesPage } from "./features/customers/ReceivablesPage";
import { QuotePage, QuotesPage } from "./features/documents/QuotesPages";
import { InvoicePage, InvoicesPage } from "./features/documents/InvoicesPages";
import { PurchasesPage } from "./features/suppliers/PurchasesPage";
import { PayablesPage } from "./features/suppliers/PayablesPage";
import { PurchaseReturnsPage } from "./features/suppliers/PurchaseReturns";
import { PriceListPage, PriceListsPage } from "./features/products/PriceListsPages";
import { DiscountsPage } from "./features/products/DiscountsPage";
import { CouponsPage } from "./features/products/CouponsPage";
import { PurchaseOrderPage, PurchaseOrdersPage } from "./features/suppliers/PurchaseOrdersPages";
import { SuppliersPage } from "./features/suppliers/SuppliersPage";
import { SupplierPage } from "./features/suppliers/SupplierPage";
import { AppLayout } from "./features/mobile/AppLayout";
import { HomePage } from "./features/mobile/HomePage";
import { AppSellPage } from "./features/mobile/AppSellPage";
import { HistoryPage } from "./features/mobile/HistoryPage";
import { MorePage } from "./features/mobile/MorePage";
import { opensAsApp, registerApp } from "./lib/pwa";

registerApp();

/** Phones and the installed app land on the app screens; a computer lands on the dashboard. */
function Landing() {
  return opensAsApp() ? <Navigate to="/app" replace /> : <DashboardPage />;
}

/** The till needs a wide screen; a phone gets the same sale on the phone screens. */
function Till() {
  return opensAsApp() ? <Navigate to="/app/sell" replace /> : <SellPage />;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // never retry auth/permission failures; retry flaky network once
      retry: (count, err) => !(err instanceof ApiFailure && err.status >= 400 && err.status < 500) && count < 1,
      refetchOnWindowFocus: true,
    },
  },
});

const router = createBrowserRouter([{ errorElement: <CrashPage />, children: [
  {
    element: <SetupGate when="notSetUp" />,
    children: [{ path: "/setup", element: <SetupWizard /> }],
  },
  {
    element: <SetupGate when="setUp" />,
    children: [
      { path: "/login", element: <LoginPage /> },
      {
        element: <AuthGate passwordChange />,
        children: [{ path: "/change-password", element: <ChangePasswordPage /> }],
      },
      {
        element: <AuthGate />,
        children: [
          // the till is full-screen: no sidebar
          { path: "/sell", element: <RequirePermission anyOf={["sell"]}><Till /></RequirePermission> },
          {
            path: "/app",
            element: <AppLayout />,
            children: [
              { index: true, element: <HomePage /> },
              { path: "sell", element: <RequirePermission anyOf={["sell"]}><AppSellPage /></RequirePermission> },
              { path: "history", element: <RequirePermission anyOf={["sales.view"]}><HistoryPage /></RequirePermission> },
              { path: "customers", element: <RequirePermission anyOf={["customers.view"]}><CustomersPage /></RequirePermission> },
              { path: "customers/:id", element: <RequirePermission anyOf={["customers.view"]}><CustomerPage /></RequirePermission> },
              { path: "trip", element: <RequirePermission anyOf={["vans.track_self"]}><TripPage /></RequirePermission> },
              { path: "map", element: <RequirePermission anyOf={["vans.view_map"]}><VanMapPage /></RequirePermission> },
              { path: "more", element: <MorePage /> },
            ],
          },
          {
            element: <AppShell />,
            children: [{ errorElement: <CrashPage framed />, children: [
              { index: true, element: <Landing /> },
              { path: "/customers", element: <RequirePermission anyOf={["customers.view"]}><CustomersPage /></RequirePermission> },
              { path: "/customers/:id", element: <RequirePermission anyOf={["customers.view"]}><CustomerPage /></RequirePermission> },
              { path: "/quotations", element: <RequirePermission anyOf={["sales.quote"]}><QuotesPage /></RequirePermission> },
              { path: "/quotations/:id", element: <RequirePermission anyOf={["sales.quote"]}><QuotePage /></RequirePermission> },
              { path: "/invoices", element: <RequirePermission anyOf={["sales.invoice"]}><InvoicesPage /></RequirePermission> },
              { path: "/invoices/:id", element: <RequirePermission anyOf={["sales.invoice"]}><InvoicePage /></RequirePermission> },
              { path: "/purchase-orders", element: <RequirePermission anyOf={["po.create", "po.approve", "stock.receive", "suppliers.manage"]}><PurchaseOrdersPage /></RequirePermission> },
              { path: "/purchase-orders/:id", element: <RequirePermission anyOf={["po.create", "po.approve", "stock.receive", "suppliers.manage"]}><PurchaseOrderPage /></RequirePermission> },
              { path: "/coupons", element: <RequirePermission anyOf={["promotions.manage"]}><CouponsPage /></RequirePermission> },
              { path: "/discounts", element: <RequirePermission anyOf={["promotions.manage"]}><DiscountsPage /></RequirePermission> },
              { path: "/price-lists", element: <RequirePermission anyOf={["pricelists.manage"]}><PriceListsPage /></RequirePermission> },
              { path: "/price-lists/:id", element: <RequirePermission anyOf={["pricelists.manage"]}><PriceListPage /></RequirePermission> },
              { path: "/purchase-returns", element: <RequirePermission anyOf={["supplier.return", "stock.view", "suppliers.manage", "supplier.pay"]}><PurchaseReturnsPage /></RequirePermission> },
              { path: "/payables", element: <RequirePermission anyOf={["suppliers.manage", "supplier.pay"]}><PayablesPage /></RequirePermission> },
              { path: "/purchases", element: <RequirePermission anyOf={["stock.view", "suppliers.manage", "supplier.pay"]}><PurchasesPage /></RequirePermission> },
              { path: "/suppliers", element: <RequirePermission anyOf={["suppliers.manage", "supplier.pay"]}><SuppliersPage /></RequirePermission> },
              { path: "/suppliers/:id", element: <RequirePermission anyOf={["suppliers.manage", "supplier.pay"]}><SupplierPage /></RequirePermission> },
              { path: "/reports/receivables", element: <RequirePermission anyOf={["customers.view"]}><ReceivablesPage /></RequirePermission> },
              { path: "/staff", element: <RequirePermission anyOf={["staff.view"]}><StaffPage /></RequirePermission> },
              { path: "/roles", element: <RequirePermission anyOf={["staff.view", "roles.manage"]}><RolesPage /></RequirePermission> },
              { path: "/settings/business", element: <RequirePermission anyOf={["settings.manage"]}><BusinessSettingsPage /></RequirePermission> },
              { path: "/settings/receipt", element: <RequirePermission anyOf={["settings.manage"]}><ReceiptSettingsPage /></RequirePermission> },
              { path: "/settings/taxes", element: <RequirePermission anyOf={["settings.manage"]}><TaxesPage /></RequirePermission> },
              { path: "/settings/prefixes", element: <RequirePermission anyOf={["settings.manage"]}><PrefixesPage /></RequirePermission> },
              { path: "/settings/appearance", element: <AppearancePage /> },
              { path: "/settings/devices", element: <DevicesPage /> },
              { path: "/reports/margin", element: <RequirePermission anyOf={["reports.margin"]}><MarginPage /></RequirePermission> },
              { path: "/settings/branches", element: <RequirePermission anyOf={["branches.manage"]}><BranchesPage /></RequirePermission> },
              { path: "/settings/currencies", element: <RequirePermission anyOf={["settings.manage"]}><CurrenciesPage /></RequirePermission> },
              { path: "/audit", element: <RequirePermission anyOf={["audit.view"]}><AuditPage /></RequirePermission> },
              { path: "/products", element: <RequirePermission anyOf={["items.view"]}><ProductsPage /></RequirePermission> },
              { path: "/rates", element: <RatesPage /> },
              { path: "/inventory", element: <RequirePermission anyOf={["stock.view"]}><InventoryPage key="all" /></RequirePermission> },
              { path: "/cash", element: <RequirePermission anyOf={["drawer.open", "cash.expense", "cash.safe", "reports.cash"]}><CashPage /></RequirePermission> },
              { path: "/payments", element: <RequirePermission anyOf={["cash.expense", "reports.cash"]}><PaymentsPage /></RequirePermission> },
              { path: "/sales", element: <RequirePermission anyOf={["sales.view"]}><SalesPage /></RequirePermission> },
              { path: "/reports/day", element: <RequirePermission anyOf={["reports.sales"]}><DayReportPage /></RequirePermission> },
              { path: "/inventory/low", element: <RequirePermission anyOf={["stock.view"]}><InventoryPage mode="low" key="low" /></RequirePermission> },
              { path: "/inventory/receipts", element: <RequirePermission anyOf={["stock.view"]}><ReceiptsPage /></RequirePermission> },
              { path: "/inventory/adjustments", element: <RequirePermission anyOf={["stock.view"]}><AdjustmentsPage /></RequirePermission> },
              { path: "/inventory/transfers", element: <RequirePermission anyOf={["stock.view"]}><TransfersPage /></RequirePermission> },
              { path: "/inventory/counts", element: <RequirePermission anyOf={["stock.count"]}><CountsPage /></RequirePermission> },
              { path: "/sub-categories", element: <RequirePermission anyOf={["items.edit"]}><SubCategoriesPage /></RequirePermission> },
              { path: "/brands", element: <RequirePermission anyOf={["items.edit"]}><BrandsPage /></RequirePermission> },
              { path: "/units", element: <RequirePermission anyOf={["items.edit"]}><UnitsPage /></RequirePermission> },
              { path: "/attributes", element: <RequirePermission anyOf={["items.edit"]}><AttributesPage /></RequirePermission> },
              { path: "/products/categories", element: <RequirePermission anyOf={["items.view"]}><CategoriesPage /></RequirePermission> },
              { path: "/settings/locations", element: <RequirePermission anyOf={["branches.manage", "stock.view"]}><LocationsPage /></RequirePermission> },
              { path: "/sales/returns", element: <RequirePermission anyOf={["sales.view"]}><ReturnsPage /></RequirePermission> },
              { path: "/finance/categories", element: <RequirePermission anyOf={["settings.manage"]}><FinanceCategoriesPage /></RequirePermission> },
              { path: "/finance/income", element: <RequirePermission anyOf={["drawer.open", "cash.safe", "cash.pay_other", "reports.cash"]}><IncomePage /></RequirePermission> },
              { path: "/finance/transfers", element: <RequirePermission anyOf={["cash.safe", "cash.transfer", "reports.cash"]}><MoneyTransfersPage /></RequirePermission> },
              { path: "/finance/accounts", element: <RequirePermission anyOf={["cash.safe", "reports.cash"]}><AccountsPage /></RequirePermission> },
              { path: "/finance/statement", element: <RequirePermission anyOf={["cash.safe", "reports.cash"]}><StatementPage /></RequirePermission> },
              { path: "/labels", element: <RequirePermission anyOf={["labels.print"]}><LabelsPage /></RequirePermission> },
              { path: "/reports/sales", element: <RequirePermission anyOf={["reports.sales"]}><SalesByItemPage /></RequirePermission> },
              { path: "/reports/places", element: <RequirePermission anyOf={["reports.sales"]}><SalesByLocationPage /></RequirePermission> },
              { path: "/reports/best-sellers", element: <RequirePermission anyOf={["reports.sales"]}><BestSellersPage /></RequirePermission> },
              { path: "/reports/stock-history", element: <RequirePermission anyOf={["reports.stock"]}><StockHistoryPage /></RequirePermission> },
              { path: "/trip", element: <RequirePermission anyOf={["vans.track_self"]}><TripPage /></RequirePermission> },
              { path: "/vans/map", element: <RequirePermission anyOf={["vans.view_map"]}><VanMapPage /></RequirePermission> },
              { path: "/vans", element: <RequirePermission anyOf={["vans.manage", "vans.view_map"]}><VansPage /></RequirePermission> },
              { path: "/vans/trips/:id", element: <RequirePermission anyOf={["vans.view_map"]}><TripPathPage /></RequirePermission> },
              { path: "/account", element: <AccountPage /> },
              { path: "*", element: <NotFoundPage /> },
            ] }],
          },
        ],
      },
    ],
  },
] }]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ToastProvider>
          <OfflineBar />
          <RouterProvider router={router} />
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
