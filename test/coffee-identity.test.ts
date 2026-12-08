import assert from "node:assert/strict";
import { test } from "node:test";
import { isSameCoffee, similarity } from "../src/coffee-identity.ts";

test("the three Burunga records from the local database are one coffee", () => {
  const a = { name: "Burundi Burunga — Figa Coffee", roaster: "Figa Coffee", process: "Washed" };
  const b = { name: "Burundi Burunga", roaster: "Figa Coffee – Filip Kucharczyk", process: "Washed" };
  const c = { name: "Burundi Burunga Washed", roaster: "Figa Coffee Palarnia Kawy – Filip Kucharczyk", process: "Washed" };
  assert.ok(isSameCoffee(a, b));
  assert.ok(isSameCoffee(a, c));
  assert.ok(isSameCoffee(b, c));
});

test("a name with an experiment suffix is offered as similar, not merged silently", () => {
  const base = { name: "Tanzania Bourbon KT423", process: "Washed" };
  const suffixed = { name: "Tanzania Bourbon KT423 2-pulse", process: "Washed" };
  assert.equal(isSameCoffee(base, suffixed), false);
  assert.ok(similarity(base, suffixed) >= 0.5);
});

test("different roasters are never the same coffee", () => {
  assert.equal(isSameCoffee({ name: "Ethiopia Guji", roaster: "Palarnia A" }, { name: "Ethiopia Guji", roaster: "Palarnia B" }), false);
  assert.equal(similarity({ name: "Ethiopia Guji", roaster: "Palarnia A" }, { name: "Ethiopia Guji", roaster: "Palarnia B" }), 0);
});
