import assert from "node:assert/strict";
import { test } from "node:test";
import type { BrewLever, RecipeProposal } from "../src/domain.ts";
import { checkProposalSet, perceptibleDifferences } from "../src/recipe/diversity.ts";

function proposal(title: string, lever: BrewLever, overrides: Partial<{ grind: string; ratio: number; temp: number; pulses: number[]; interval: number; bloomS: number }> = {}): RecipeProposal {
  const pulses = overrides.pulses ?? [93, 93, 93];
  return {
    title, variation: title, primaryLever: lever, hypothesis: "h", tasteTarget: "t", predictedCup: "c", falsifiedIf: "f",
    rationale: "r", experiment: "e", risk: "low", sourceIds: [], warnings: [], assumptions: [], confidence: "medium",
    recipe: {
      waterMl: 300, doseG: 18.8, ratio: overrides.ratio ?? 16,
      grinder: { model: "Fellow Opus 2", setting: overrides.grind ?? "6.5", type: "initial", confidence: "starting_point" },
      aiden: {
        temperatureC: overrides.temp ?? pulses[0], bloomEnabled: true, bloomRatio: 2, bloomDurationS: overrides.bloomS ?? 35,
        pulseCount: pulses.length, pulseIntervalS: overrides.interval ?? 30, pulseTemperaturesC: pulses,
      },
    },
  };
}

test("rejects the observed Tanzania-style set: same recipe, temperature curve ±1 °C", () => {
  const set = [
    proposal("Stały 93", "baseline", { temp: 93, pulses: [93, 93, 93] }),
    proposal("Malejący 94→92", "temperature", { temp: 94, pulses: [94, 93, 92] }),
    proposal("Rosnący 92→94", "temperature", { temp: 92, pulses: [92, 93, 94] }),
  ];
  assert.throws(() => checkProposalSet(set), (error: Error & { code?: string }) => error.code === "PROPOSAL_SET_TOO_SIMILAR");
});

test("rejects grinder 4.7 vs 4.8 with everything else equal", () => {
  assert.throws(() => checkProposalSet([proposal("A", "grind", { grind: "4.7" }), proposal("B", "grind", { grind: "4.8" })]));
});

test("accepts a set where each proposal moves a different lever perceptibly", () => {
  const result = checkProposalSet([
    proposal("Baseline", "baseline"),
    proposal("Drobniej", "grind", { grind: "5.5" }),
    proposal("Cieplej", "temperature", { temp: 96, pulses: [96, 96, 96] }),
    proposal("Ciaśniej", "ratio", { ratio: 15 }),
  ]);
  assert.deepEqual(result.setWarnings, []);
  assert.ok(result.perProposal.every((warnings) => warnings.length === 0));
});

test("a wide temperature curve with the same mean counts as perceptible", () => {
  const constant = proposal("Stały", "baseline").recipe;
  const falling = proposal("Malejący", "temperature", { temp: 96, pulses: [96, 93, 90] }).recipe;
  assert.deepEqual(perceptibleDifferences(constant, falling), ["temperature"]);
});

test("warns when a proposal repeats an earlier recipe and when the declared lever is not changed", () => {
  const earlier = proposal("Stary", "baseline", { grind: "5.5" });
  const result = checkProposalSet(
    [proposal("Powtórka", "grind", { grind: "5.5" }), proposal("Cieplej", "temperature", { temp: 97, pulses: [97, 97, 97], grind: "5.5" })],
    [{ recipeId: "recipe_old", title: "Stary", recipe: earlier.recipe }],
  );
  assert.match(result.perProposal[0].join(" "), /recipe_old/);
  assert.match(result.perProposal[0].join(" "), /Deklarowana dźwignia grind/);
});
