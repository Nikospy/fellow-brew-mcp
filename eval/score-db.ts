// Baseline: scores every proposal set stored in the local D1 database.
// Usage: npm run eval:score [-- path/to/d1.sqlite]
import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { scoreSet, summarize } from "./metrics.ts";
import { isSameCoffee } from "../src/coffee-identity.ts";

const defaultDir = ".wrangler/state/v3/d1/miniflare-D1DatabaseObject";
const path = process.argv[2] ?? join(defaultDir, readdirSync(defaultDir).find((file) => file.endsWith(".sqlite") && file !== "metadata.sqlite")!);
const db = new DatabaseSync(path, { readOnly: true });

const rows = db.prepare(`
  SELECT r.proposal_group_id AS groupId, c.name AS coffee, r.recipe_payload_json AS payload, r.research_snapshot_id AS snapshotId
  FROM brew_recipes r JOIN coffees c ON c.id = r.coffee_id
  WHERE r.proposal_group_id IS NOT NULL ORDER BY r.created_at`).all() as Array<{ groupId: string; coffee: string; payload: string; snapshotId: string | null }>;

const groups = new Map<string, typeof rows>();
for (const row of rows) groups.set(row.groupId, [...(groups.get(row.groupId) ?? []), row]);

const sourcesFor = db.prepare("SELECT url FROM research_sources WHERE snapshot_id = ?");
const scores = [...groups.values()].map((group) => scoreSet({
  label: group[0].coffee,
  recipes: group.map((row) => { const p = JSON.parse(row.payload); return { title: p.title, primaryLever: p.primaryLever, ...p.recipe }; }),
  sourceUrls: group[0].snapshotId ? (sourcesFor.all(group[0].snapshotId) as Array<{ url: string }>).map((s) => s.url) : [],
}));

for (const score of scores) console.log(JSON.stringify(score));
console.log("SUMMARY", JSON.stringify(summarize(scores)));

const coffees = db.prepare("SELECT id, name, roaster, origin, process FROM coffees").all() as Array<{ id: string; name: string; roaster: string | null; process: string | null }>;
const merged = coffees.flatMap((a, i) => coffees.slice(i + 1).filter((b) => isSameCoffee(a, b)).map((b) => `${a.name} = ${b.name}`));
console.log("IDENTITY MERGES", JSON.stringify(merged));
