import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { crc32, toCsv, toXlsx } from "./sheet.js";

test("csv: BOM, quoting, and no formula injection", () => {
  const csv = toCsv([
    ["الصنف", "سعر"],
    ['Glass "Pro", 1L', 5.5],
    ["=HYPERLINK(1)", -3],
  ]);
  assert.equal(csv[0], "﻿");
  assert.equal(csv.slice(1), 'الصنف,سعر\r\n"Glass ""Pro"", 1L",5.5\r\n\'=HYPERLINK(1),-3');
});

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

/** read the stored entries back out of the zip, like Excel would */
function unzip(buf: Uint8Array): Map<string, string> {
  const files = new Map<string, string>();
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const size = view.getUint32(at + 18, true);
    const nameLen = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(buf.subarray(at + 30, at + 30 + nameLen));
    const data = buf.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    files.set(name, new TextDecoder().decode(method === 8 ? inflateRawSync(data) : data));
    at += 30 + nameLen + size;
  }
  return files;
}

test("xlsx: a valid package with numbers as numbers, escaped text, RTL", () => {
  const files = unzip(toXlsx([["الصنف", "الكمية"], ["A & <B>", 12], [null, 3.25]], { sheetName: "Stock/2026", rtl: true }));
  assert.deepEqual([...files.keys()], ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = files.get("xl/worksheets/sheet1.xml")!;
  assert.match(sheet, /rightToLeft="1"/);
  assert.match(sheet, /<c r="B2"><v>12<\/v><\/c>/);
  assert.match(sheet, /<c r="B3"><v>3.25<\/v><\/c>/);
  assert.match(sheet, /A &amp; &lt;B&gt;/);
  assert.match(sheet, /<c r="A1" t="inlineStr" s="1">/);
  assert.match(files.get("xl/workbook.xml")!, /name="Stock 2026"/);
});
