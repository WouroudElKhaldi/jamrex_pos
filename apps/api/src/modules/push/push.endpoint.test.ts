import assert from "node:assert/strict";
import { test } from "node:test";
import { isPushEndpoint } from "./push.endpoint";

test("the real push services are accepted", () => {
  for (const url of [
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
  ])
    assert.equal(isPushEndpoint(url), true, url);
});

test("anything else is refused, so a user can't make the server call their own address", () => {
  for (const url of [
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://user:pw@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilpush.apple.com.example/x",
    "https://notpush.services.mozilla.com/x",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://169.254.169.254/latest/meta-data",
    "not a url",
  ])
    assert.equal(isPushEndpoint(url), false, url);
});
