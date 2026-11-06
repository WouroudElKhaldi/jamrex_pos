import assert from "node:assert/strict";
import { test } from "node:test";
import { ageDebts, creditRoom, openDebts } from "./debt.js";

const at = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString();

test("a payment clears the oldest debt first", () => {
  const open = openDebts([
    { amount: 1000, at: at(1) },
    { amount: 500, at: at(2) },
    { amount: -1200, at: at(3) },
  ]);
  assert.deepEqual(open.map((d) => d.open), [300]);
  assert.equal(open[0]!.at, at(2));
});

test("what is open always adds up to the balance", () => {
  const entries = [
    { amount: 700, at: at(1) },
    { amount: -100, at: at(2) },
    { amount: 400, at: at(3) },
    { amount: -250, at: at(4) },
    { amount: 90, at: at(5) },
  ];
  const balance = entries.reduce((n, e) => n + e.amount, 0);
  assert.equal(openDebts(entries).reduce((n, d) => n + d.open, 0), balance);
});

test("a payment made before a later sale still counts against it", () => {
  assert.deepEqual(openDebts([{ amount: -300, at: at(1) }, { amount: 1000, at: at(2) }]).map((d) => d.open), [700]);
});

test("a customer in credit has nothing open", () => {
  assert.deepEqual(openDebts([{ amount: 100, at: at(1) }, { amount: -150, at: at(2) }]), []);
});

test("debts are aged by how long they have been open", () => {
  const now = new Date(Date.UTC(2026, 3, 30));
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
  assert.deepEqual(
    ageDebts([{ open: 1, at: days(30) }, { open: 2, at: days(31) }, { open: 4, at: days(60) }, { open: 8, at: days(61) }, { open: 16, at: days(90) }, { open: 32, at: days(91) }], now),
    { current: 1, d31: 6, d61: 24, d91: 32 },
  );
});

test("credit room never goes below zero", () => {
  assert.equal(creditRoom(1000, 400), 600);
  assert.equal(creditRoom(1000, 1500), 0);
  assert.equal(creditRoom(0, 0), 0);
});
