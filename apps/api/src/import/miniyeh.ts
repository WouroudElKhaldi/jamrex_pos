/**
 * Import (or refresh) the Jamrex Miniyeh shop catalogue into this POS, from a pg_dump file.
 *
 *   npm run import:miniyeh -w @pos/api -- <path/to/jamrex.dump> [--images path/to/uploads.tar.gz] [--dry-run]
 *
 * One-way and re-runnable: the shop is only ever read (pg_restore turns the dump file into text,
 * no database is touched). Items are matched by `sourceKey`, so running it again updates names,
 * category, photo (with --images: copied into MEDIA_DIR) and retail price (a new price row only when it changed) and adds new variants.
 * Names corrected by hand (namesLocked) are kept. Stock and cost are never imported.
 * Needs pg_restore on PATH, or its full path in PG_RESTORE.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { normalizeSearch } from "@pos/shared";
import { parseCopyDump, planCatalogue, readTar } from "./miniyeh-map";

const RETAIL_LIST = "retail";
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const TABLES = [
  "Category",
  "Product",
  "ProductCategory",
  "ProductSize",
  "ProductOption",
  "ProductImage",
  "Variant",
];
const ACTOR = "Import (Jamrex shop)";

const args = process.argv.slice(2);
const dumpPath = args.find(
  (a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--images",
);
const imagesArchive = args.includes("--images")
  ? args[args.indexOf("--images") + 1]!
  : null;
const dryRun = args.includes("--dry-run");
if (!dumpPath) {
  console.error(
    "usage: import:miniyeh <jamrex.dump> [--images uploads.tar.gz] [--dry-run]",
  );
  process.exit(1);
}

/**
 * Read the shop's uploads archive (.tar.gz) and copy each photo an item uses into
 * MEDIA_DIR/miniyeh/<same path>. Returns shop path → POS URL for the photos found.
 */
function copyPhotos(paths: string[]): Map<string, string> {
  const found = new Map<string, string>();
  if (!imagesArchive) return found;
  const archive = readTar(gunzipSync(readFileSync(imagesArchive)));
  const media = path.resolve(process.env.MEDIA_DIR || "./media", "miniyeh");
  for (const p of new Set(paths)) {
    // shop paths are plain "2026/09/ab12.webp"; anything else is skipped
    if (!/^[\w-]+(\/[\w-]+)*\.(webp|jpe?g|png)$/i.test(p)) continue;
    const bytes = archive.get(p);
    if (!bytes) continue;
    mkdirSync(path.dirname(path.join(media, p)), { recursive: true });
    writeFileSync(path.join(media, p), bytes);
    found.set(p, `/api/media/miniyeh/${p}`);
  }
  return found;
}

const sql = execFileSync(
  process.env.PG_RESTORE || "pg_restore",
  ["-a", ...TABLES.flatMap((t) => ["-t", t]), "-f", "-", dumpPath],
  { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
);
const plan = planCatalogue(parseCopyDump(sql));
console.log(
  `dump: ${plan.categories.length} categories, ${plan.items.length} variants`,
);
if (dryRun) process.exit(0);
const photos = copyPhotos(
  plan.items.flatMap((i) => (i.imagePath ? [i.imagePath] : [])),
);
if (imagesArchive) console.log(`photos copied: ${photos.size}`);
const photoOf = (p: string | null) => (p ? (photos.get(p) ?? null) : null);

async function main(): Promise<void> {
  const db = new PrismaClient();
  const counts = {
    categoriesAdded: 0,
    categoriesUpdated: 0,
    itemsAdded: 0,
    itemsUpdated: 0,
    pricesChanged: 0,
  };

  await db.$transaction(
    async (tx) => {
      const catIds = new Map<string, string>();
      for (const c of plan.categories) {
        const existing = await tx.category.findUnique({
          where: { sourceKey: c.sourceKey },
        });
        const row = existing
          ? await tx.category.update({
              where: { id: existing.id },
              data: {
                nameAr: c.nameAr,
                nameEn: c.nameEn,
                sortOrder: c.sortOrder,
              },
            })
          : await tx.category.create({ data: c });
        counts[existing ? "categoriesUpdated" : "categoriesAdded"]++;
        catIds.set(c.sourceKey, row.id);
      }

      const newCode = async (sku: string | null) => {
        if (sku && !(await tx.item.findUnique({ where: { code: sku } })))
          return sku;
        for (;;) {
          const code =
            "I" +
            Array.from(
              { length: 6 },
              () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
            ).join("");
          if (!(await tx.item.findUnique({ where: { code } }))) return code;
        }
      };
      const setPrice = (packId: string, amount: number) =>
        tx.priceChange.create({
          data: {
            packId,
            priceListId: RETAIL_LIST,
            amount,
            actorName: ACTOR,
            source: "import",
            reason: "Jamrex shop price",
          },
        });

      for (const it of plan.items) {
        const categoryId = it.categoryKey
          ? (catIds.get(it.categoryKey) ?? null)
          : null;
        const existing = await tx.item.findUnique({
          where: { sourceKey: it.sourceKey },
          include: { packs: { include: { barcodes: true } } },
        });
        if (!existing) {
          const code = await newCode(it.sku);
          const names = {
            nameAr: it.nameAr,
            nameEn: it.nameEn,
            sizeAr: it.sizeAr,
            sizeEn: it.sizeEn,
            variantAr: it.variantAr,
            variantEn: it.variantEn,
          };
          const item = await tx.item.create({
            data: {
              ...names,
              code,
              categoryId,
              imageUrl: photoOf(it.imagePath),
              active: it.active,
              sourceKey: it.sourceKey,
              searchText: normalizeSearch(
                [...Object.values(names), code].join(" "),
              ),
            },
          });
          const pack = await tx.pack.create({
            data: {
              itemId: item.id,
              kind: "UNIT",
              nameAr: "حبّة",
              nameEn: "Single",
              qtyBase: 1,
            },
          });
          await setPrice(pack.id, it.price);
          counts.itemsAdded++;
          counts.pricesChanged++;
          continue;
        }
        const names = existing.namesLocked
          ? existing
          : {
              nameAr: it.nameAr,
              nameEn: it.nameEn,
              sizeAr: it.sizeAr,
              sizeEn: it.sizeEn,
              variantAr: it.variantAr,
              variantEn: it.variantEn,
            };
        const barcodes = existing.packs.flatMap((p) =>
          p.barcodes.map((b) => b.code),
        );
        await tx.item.update({
          where: { id: existing.id },
          data: {
            nameAr: names.nameAr,
            nameEn: names.nameEn,
            sizeAr: names.sizeAr,
            sizeEn: names.sizeEn,
            variantAr: names.variantAr,
            variantEn: names.variantEn,
            categoryId,
            imageUrl: photoOf(it.imagePath) ?? existing.imageUrl,
            active: it.active,
            searchText: normalizeSearch(
              [
                names.nameAr,
                names.nameEn,
                names.sizeAr,
                names.sizeEn,
                names.variantAr,
                names.variantEn,
                existing.code,
                ...barcodes,
              ].join(" "),
            ),
          },
        });
        counts.itemsUpdated++;
        const single = existing.packs.find((p) => p.qtyBase === 1);
        if (single) {
          const current = await tx.priceChange.findFirst({
            where: { packId: single.id, priceListId: RETAIL_LIST },
            orderBy: { id: "desc" },
          });
          if (current?.amount !== it.price) {
            await setPrice(single.id, it.price);
            counts.pricesChanged++;
          }
        }
      }

      await tx.auditEvent.create({
        data: {
          actorName: ACTOR,
          action: "catalogue.import",
          entity: "item",
          summary: `Jamrex shop import: ${JSON.stringify(counts)}`,
          after: counts,
        },
      });
    },
    { timeout: 120_000 },
  );

  await db.$disconnect();
  console.log(counts);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
