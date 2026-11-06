/**
 * Pure part of the Jamrex Miniyeh catalogue import: read the COPY blocks of a `pg_restore -a -f -`
 * text dump and turn the shop's products into POS categories and items. No database here, so it
 * is easy to test. One shop variant (size × scent/colour) becomes one POS item.
 */

export type Row = Record<string, string | null>;
export type Tables = Map<string, Row[]>;

/** Undo COPY text escaping: \N is null; \n \t \r \\ and octal/hex escapes. */
function unescape(field: string): string | null {
  if (field === "\\N") return null;
  return field.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (_, e: string) => {
    if (e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v" } as Record<string, string>)[e] ?? e;
  });
}

export function parseCopyDump(sql: string): Tables {
  const tables: Tables = new Map();
  const lines = sql.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^COPY public\."?(\w+)"? \((.+)\) FROM stdin;$/.exec(lines[i]!);
    if (!m) continue;
    const cols = m[2]!.split(", ").map((c) => c.replace(/^"|"$/g, ""));
    const rows: Row[] = [];
    for (i++; i < lines.length && lines[i] !== "\\."; i++) {
      const fields = lines[i]!.split("\t");
      rows.push(Object.fromEntries(cols.map((c, k) => [c, unescape(fields[k] ?? "\\N")])));
    }
    tables.set(m[1]!, rows);
  }
  return tables;
}

export interface CategoryPlan {
  sourceKey: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  active: boolean;
}

export interface ItemPlan {
  sourceKey: string;
  sku: string | null;
  nameAr: string;
  nameEn: string;
  sizeAr: string;
  sizeEn: string;
  variantAr: string;
  variantEn: string;
  categoryKey: string | null;
  /** the shop's upload path, e.g. "2026/09/ab12.webp" (relative to its uploads folder) */
  imagePath: string | null;
  active: boolean;
  /** retail price of a single, in cents */
  price: number;
}

const t = (v: string | null | undefined) => (v ?? "").trim();
const num = (v: string | null | undefined) => Number(v ?? 0);
const bool = (v: string | null | undefined) => v === "t";

/** "12.50" → 1250, without floating-point surprises */
export function toCents(price: string): number {
  const [whole, frac = ""] = price.trim().split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

export function planCatalogue(tables: Tables): { categories: CategoryPlan[]; items: ItemPlan[] } {
  const get = (n: string) => tables.get(n) ?? [];
  const categories = get("Category").map<CategoryPlan>((c) => ({
    sourceKey: `miniyeh:category:${c.id}`,
    nameEn: t(c.nameEn),
    nameAr: t(c.nameAr) || t(c.nameEn),
    sortOrder: num(c.sortOrder),
    active: bool(c.visible),
  }));
  const catOrder = new Map(get("Category").map((c) => [c.id!, num(c.sortOrder)]));
  const productCat = new Map<string, string>();
  for (const pc of [...get("ProductCategory")].sort((a, b) => (catOrder.get(a.categoryId!) ?? 0) - (catOrder.get(b.categoryId!) ?? 0)))
    if (!productCat.has(pc.productId!)) productCat.set(pc.productId!, pc.categoryId!);

  const products = new Map(get("Product").map((p) => [p.id!, p]));
  const sizes = new Map(get("ProductSize").map((s) => [s.id!, s]));
  const options = new Map(get("ProductOption").map((o) => [o.id!, o]));
  const images = new Map(get("ProductImage").map((im) => [im.id!, im]));
  const firstImage = new Map<string, Row>();
  for (const im of [...get("ProductImage")].sort((a, b) => num(a.sortOrder) - num(b.sortOrder))) if (!firstImage.has(im.productId!)) firstImage.set(im.productId!, im);

  const items: ItemPlan[] = [];
  for (const v of get("Variant")) {
    const p = products.get(v.productId!);
    if (!p || !v.price) continue;
    const size = v.sizeId ? sizes.get(v.sizeId) : undefined;
    const option = v.optionId ? options.get(v.optionId) : undefined;
    const image = (option?.imageId ? images.get(option.imageId) : undefined) ?? firstImage.get(p.id!);
    const catId = productCat.get(p.id!);
    items.push({
      sourceKey: `miniyeh:variant:${v.id}`,
      sku: t(v.sku) || null,
      nameEn: t(p.nameEn),
      nameAr: t(p.nameAr) || t(p.nameEn),
      sizeEn: t(size?.labelEn),
      sizeAr: t(size?.labelAr) || t(size?.labelEn),
      variantEn: t(option?.labelEn),
      variantAr: t(option?.labelAr) || t(option?.labelEn),
      categoryKey: catId ? `miniyeh:category:${catId}` : null,
      imagePath: image?.path && !image.path.startsWith("/") && !image.path.startsWith("http") ? image.path : null,
      active: bool(p.active) && bool(v.active),
      price: toCents(v.price!),
    });
  }
  return { categories, items };
}

/**
 * The regular files of an (uncompressed) tar archive, by path without a leading "./".
 * Enough for the shop's uploads backup; no external tar needed (Git Bash tar misreads "C:").
 */
export function readTar(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const text = (from: number, len: number) => buf.toString("utf8", from, from + len).replace(/\0[\s\S]*$/, "");
  for (let at = 0; at + 512 <= buf.length; ) {
    if (buf[at] === 0) break; // end-of-archive block
    const size = parseInt(text(at + 124, 12).trim() || "0", 8);
    const type = text(at + 156, 1);
    const prefix = text(at + 257, 6).startsWith("ustar") ? text(at + 345, 155) : "";
    const name = (prefix ? `${prefix}/` : "") + text(at, 100);
    if (type === "0" || type === "") files.set(name.replace(/^\.\//, ""), buf.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
