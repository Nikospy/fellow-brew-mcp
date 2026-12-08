// Scores eval outputs: files named <version>-<case>.json holding coffee_prepare_recipe arguments.
// Usage: node --experimental-strip-types eval/score-runs.ts <dir>
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { coffeePrepareInputSchema } from "../src/domain.ts";
import { normalizeRecipeCandidate } from "../src/recipe/engine.ts";
import { checkProposalSet } from "../src/recipe/diversity.ts";
import { scoreSet, summarize } from "./metrics.ts";

const dir = process.argv[2];
const byVersion = new Map<string, ReturnType<typeof scoreSet>[]>();
for (const file of readdirSync(dir).filter((name) => name.endsWith(".json")).sort()) {
  const [version] = file.split("-");
  const input = JSON.parse(readFileSync(join(dir, file), "utf8"));
  const recipes = input.proposals.map((candidate: Record<string, any>) => ({
    title: candidate.title,
    primaryLever: candidate.primaryLever ?? null,
    ratio: candidate.ratio,
    grinder: { setting: String(candidate.grinderSetting).match(/(\d+(?:[.,]\d+)?)\s*(?:\([^)]*\))?\s*$/)?.[1] ?? "NaN" },
    aiden: {
      temperatureC: candidate.temperatureC,
      pulseTemperaturesC: candidate.pulseTemperaturesC,
      bloomEnabled: candidate.bloomEnabled ?? true,
      bloomRatio: candidate.bloomRatio ?? 2,
      bloomDurationS: candidate.bloomDurationS ?? 35,
      pulseCount: candidate.pulseCount ?? 3,
      pulseIntervalS: candidate.pulseIntervalS ?? 30,
    },
  }));
  const score = scoreSet({ label: file, recipes, sourceUrls: (input.research?.sources ?? []).map((source: { url: string }) => source.url) });
  let mcpV2 = "accepted";
  try {
    const parsed = coffeePrepareInputSchema.parse(input);
    checkProposalSet(parsed.proposals.map((candidate) => normalizeRecipeCandidate(candidate, parsed.coffee)));
  } catch (error) {
    mcpV2 = (error as { code?: string; name?: string }).code ?? (error as Error).name;
  }
  const params = recipes.map((r: any) => `${r.grinder.setting}/${r.ratio}/${r.aiden.temperatureC}${r.aiden.pulseTemperaturesC ? `[${r.aiden.pulseTemperaturesC.join(",")}]` : ""}/b${r.aiden.bloomDurationS}x${r.aiden.bloomRatio}/p${r.aiden.pulseCount}@${r.aiden.pulseIntervalS}`);
  console.log(JSON.stringify({ ...score, mcpV2, params }));
  byVersion.set(version, [...(byVersion.get(version) ?? []), score]);
}
for (const [version, scores] of byVersion) console.log("SUMMARY", version, JSON.stringify(summarize(scores)));
