import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Compiles every static SQL statement against the migrated schema, so a typo fails here and not on D1. */
test("every SQL statement compiles against the migrated schema", () => {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("migrations/", root)).sort()) db.exec(read(`migrations/${file}`));

  let checked = 0;
  for (const file of ["src/persistence/store.ts", "src/apps/register.ts", "src/server.ts"]) {
    for (const [, template, quoted] of read(file).matchAll(/\.prepare\(\s*(?:`([^`]*)`|"([^"]*)")/g)) {
      const sql = template ?? quoted;
      if (sql.includes("${")) continue;
      assert.doesNotThrow(() => db.prepare(sql), `${file}: ${sql}`);
      checked += 1;
    }
  }
  assert.ok(checked > 15, `expected to find the statements, found ${checked}`);
});
