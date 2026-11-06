import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCopyDump, planCatalogue, readTar, toCents } from "./miniyeh-map";

const dump = [
  'COPY public."Category" (id, slug, "nameEn", "nameAr", "descEn", "descAr", image, "sortOrder", visible) FROM stdin;',
  "c1\tclean\tCleaning\tتنظيف\t\t\t\\N\t1\tt",
  "c0\thome\tHome\t\t\t\t\\N\t0\tt",
  "\\.",
  'COPY public."Product" (id, slug, "nameEn", "nameAr", "descEn", active) FROM stdin;',
  "p1\tbleach\tBleach\tمبيض\tLine one\\nLine two\tt",
  "\\.",
  'COPY public."ProductCategory" ("productId", "categoryId") FROM stdin;',
  "p1\tc1",
  "p1\tc0",
  "\\.",
  'COPY public."ProductSize" (id, "productId", "labelEn", "labelAr", "sortOrder") FROM stdin;',
  "s1\tp1\t1 L\t\t0",
  "\\.",
  'COPY public."ProductOption" (id, "productId", "labelEn", "labelAr", swatch, "imageId", "sortOrder") FROM stdin;',
  "o1\tp1\tLemon\tليمون\t\\N\ti2\t0",
  "\\.",
  'COPY public."ProductImage" (id, "productId", path, alt, "sortOrder") FROM stdin;',
  "i1\tp1\t2026/09/a.webp\t\t0",
  "i2\tp1\t2026/09/b.webp\t\t1",
  "\\.",
  'COPY public."Variant" (id, "productId", "sizeId", "optionId", sku, price, "compareAtPrice", stock, active) FROM stdin;',
  "v1\tp1\ts1\to1\t\\N\t1.50\t\\N\t20\tt",
  "v2\tp1\ts1\t\\N\tBL-1\t12.05\t\\N\t3\tf",
  "\\.",
].join("\n");

test("parses COPY blocks with nulls and escapes", () => {
  const tables = parseCopyDump(dump);
  assert.equal(tables.get("Product")![0]!.descEn, "Line one\nLine two");
  assert.equal(tables.get("Category")![0]!.image, null);
  assert.equal(tables.get("Variant")!.length, 2);
});

test("one item per variant, with names, size, scent, category and image", () => {
  const { categories, items } = planCatalogue(parseCopyDump(dump));
  assert.equal(categories.find((c) => c.sourceKey === "miniyeh:category:c0")!.nameAr, "Home", "Arabic falls back to English");
  const [a, b] = items;
  assert.deepEqual(a, {
    sourceKey: "miniyeh:variant:v1",
    sku: null,
    nameEn: "Bleach",
    nameAr: "مبيض",
    sizeEn: "1 L",
    sizeAr: "1 L",
    variantEn: "Lemon",
    variantAr: "ليمون",
    categoryKey: "miniyeh:category:c0",
    imagePath: "2026/09/b.webp",
    active: true,
    price: 150,
  });
  assert.equal(b!.imagePath, "2026/09/a.webp", "no option image: the product's first");
  assert.equal(b!.active, false);
  assert.equal(b!.sku, "BL-1");
});

test("prices to cents without float drift", () => {
  assert.equal(toCents("12.05"), 1205);
  assert.equal(toCents("0.1"), 10);
  assert.equal(toCents("24"), 2400);
});

test("reads regular files out of a tar archive", () => {
  const header = (name: string, size: number, type: string) => {
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write(size.toString(8).padStart(11, "0"), 124);
    h.write(type, 156);
    h.write("ustar", 257);
    return h;
  };
  const body = Buffer.from("photo-bytes");
  const tar = Buffer.concat([header("./2026/", 0, "5"), header("./2026/09/a.webp", body.length, "0"), body, Buffer.alloc(512 - body.length), Buffer.alloc(1024)]);
  const files = readTar(tar);
  assert.deepEqual([...files.keys()], ["2026/09/a.webp"]);
  assert.equal(files.get("2026/09/a.webp")!.toString(), "photo-bytes");
});
