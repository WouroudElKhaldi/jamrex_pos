// The checkout against a real PostgreSQL: npm run test:db -w @pos/api (needs TEST_DATABASE_URL: a new, empty database whose name ends in "_test").
// Runs the built API, because dependency injection needs the decorator metadata only the real build writes.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test")) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in "_test".');
Object.assign(process.env, { DATABASE_URL: url, NODE_ENV: "test", SESSION_SECRET: "test-only-".repeat(6) });

const require = createRequire(import.meta.url);
require("reflect-metadata");
const { NestFactory } = require("@nestjs/core");
const { AppModule } = require("../dist/app.module.js");
const { PrismaService } = require("../dist/core/prisma/prisma.service.js");
const { RequestContextStore } = require("../dist/core/context/request-context.js");
const { createBranchDefaults } = require("../dist/modules/business/business.service.js");
const { SalesService } = require("../dist/modules/sales/sales.service.js");
const { RETAIL_LIST } = require("../dist/modules/catalogue/catalogue.repo.js");

let app, db, sales, branch, owner, item, pack, drawer;
const as = (fn, who = owner) => RequestContextStore.run({ requestId: "test", ip: "127.0.0.1", userAgent: "test", permissions: null, branchId: branch.id, actor: { employeeId: who.id, displayName: who.displayName, isOwner: true, sessionId: "test", mustChangePassword: false } }, fn);
const checkout = (more = {}) => ({ clientRef: randomUUID(), lines: [{ packId: pack.id, qty: 2, discountBp: 0 }], discountBp: 0, customerName: "", creditAmount: 0, priceList: RETAIL_LIST, tendered: { USD: 2000 }, expectedTotal: 2000, ...more });
const sum = async (model, field, where) => Number((await db[model].aggregate({ _sum: { [field]: true }, where }))._sum[field] ?? 0);
const stock = () => sum("stockMove", "qtyBase", { itemId: item.id });
const cash = () => sum("cashMove", "amount", { cashPlaceId: drawer.id });

before(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
  app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  db = app.get(PrismaService);
  sales = app.get(SalesService);
  // money and stock rows can't be deleted here by design, so every run starts from a new database
  if ((await db.business.count()) > 0) throw new Error("This database was already used. Create a new empty one (createdb pos_test).");
  await db.business.create({ data: { nameAr: "متجر", nameEn: "Test shop", baseCurrency: "USD" } });
  await db.currency.create({ data: { code: "USD", nameAr: "دولار", nameEn: "US dollar", symbol: "$", minorUnits: 2, roundingStep: 1, isBase: true } });
  branch = await db.branch.create({ data: { code: "T1", nameAr: "فرع", nameEn: "Branch" } });
  await db.$transaction((tx) => createBranchDefaults(tx, branch.id));
  owner = await db.employee.create({ data: { username: "owner", displayName: "Owner", passwordHash: "x", isOwner: true } });
  drawer = await db.cashPlace.findFirstOrThrow({ where: { branchId: branch.id, kind: "DRAWER" } });
  await db.shift.create({ data: { branchId: branch.id, number: 1, cashPlaceId: drawer.id, employeeId: owner.id, employeeName: "Owner" } });
  item = await db.item.create({ data: { code: "SOAP", nameAr: "صابون", nameEn: "Soap", packs: { create: { kind: "UNIT", nameAr: "حبة", nameEn: "Single", qtyBase: 1 } } }, include: { packs: true } });
  pack = item.packs[0];
  await db.priceChange.create({ data: { packId: pack.id, priceListId: RETAIL_LIST, amount: 1000, actorName: "Owner" } });
  const floor = await db.location.findFirstOrThrow({ where: { branchId: branch.id, isSalesDefault: true } });
  await db.stockMove.create({ data: { branchId: branch.id, locationId: floor.id, itemId: item.id, form: "LOOSE", qtyBase: 100, kind: "RECEIVE", actorName: "Owner" } });
});
after(() => app?.close());

test("one sale takes the stock and puts the cash in the drawer", async () => {
  const sale = await as(() => sales.create(checkout()));
  assert.equal(sale.total, 2000);
  assert.equal(await stock(), 98);
  assert.equal(await cash(), 2000);
});

test("the same checkout sent five times together is one sale, and every request gets it", async () => {
  const [stockBefore, cashBefore] = [await stock(), await cash()];
  const twin = checkout();
  const all = await Promise.allSettled(Array.from({ length: 5 }, () => as(() => sales.create(twin))));
  assert.deepEqual(all.filter((r) => r.status === "rejected").map((r) => String(r.reason)), []);
  assert.equal(new Set(all.map((r) => r.value.id)).size, 1);
  assert.equal(await stock(), stockBefore - 2);
  assert.equal(await cash(), cashBefore + 2000);
});

test("five cashiers selling at the same moment all succeed, with receipt numbers in a row", async () => {
  const cashiers = await Promise.all(
    Array.from({ length: 5 }, async (_, i) => {
      const who = await db.employee.create({ data: { username: `till${i}`, displayName: `Till ${i}`, passwordHash: "x", isOwner: true } });
      const place = await db.cashPlace.create({ data: { branchId: branch.id, kind: "DRAWER", nameAr: `درج ${i}`, nameEn: `Drawer ${i}` } });
      await db.shift.create({ data: { branchId: branch.id, number: 10 + i, cashPlaceId: place.id, employeeId: who.id, employeeName: who.displayName } });
      return who;
    }),
  );
  const stockBefore = await stock();
  const all = await Promise.allSettled(cashiers.map((who) => as(() => sales.create(checkout()), who)));
  assert.deepEqual(all.filter((r) => r.status === "rejected").map((r) => String(r.reason)), []);
  const numbers = all.map((r) => r.value.number).sort((a, b) => a - b);
  assert.deepEqual(numbers, numbers.map((_, i) => numbers[0] + i));
  assert.equal(await stock(), stockBefore - 10);
});

test("a price the cashier never saw is refused, and nothing moves", async () => {
  const [stockBefore, cashBefore] = [await stock(), await cash()];
  await assert.rejects(as(() => sales.create(checkout({ expectedTotal: 1500 }))), (e) => e.code === "conflict");
  assert.equal(await stock(), stockBefore);
  assert.equal(await cash(), cashBefore);
});
