import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffPhoto } from "./photo";

test("recognises webp, jpeg and png by their bytes", () => {
  assert.equal(sniffPhoto(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")])), "webp");
  assert.equal(sniffPhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), "jpg");
  assert.equal(sniffPhoto(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "png");
});

test("refuses anything else, whatever it claims to be", () => {
  assert.equal(sniffPhoto(Buffer.from("<svg onload=alert(1)>      ")), null);
  assert.equal(sniffPhoto(Buffer.from("GIF89a......")), null);
  assert.equal(sniffPhoto(Buffer.alloc(3)), null);
});
