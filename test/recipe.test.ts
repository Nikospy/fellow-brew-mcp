import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRecipeCandidate } from "../src/recipe/engine.ts";
import { suggestDialInAdjustment } from "../src/recipe/feedback-adjustments.ts";
import { mapRecipeToAiden } from "../src/aiden/mapper.ts";

test("guardrail engine calculates dose without replacing the LLM hypothesis", () => {
  const result = normalizeRecipeCandidate(
    {
      title: "Jasny kwiat",
      variation: "wysoka temperatura i krótszy bloom",
      primaryLever: "temperature",
      predictedCup: "Wyraźniejszy jaśmin niż w wariancie chłodniejszym.",
      falsifiedIf: "Gorycz albo ściągające wykończenie.",
      hypothesis: "Wyższa temperatura wydobędzie jaśmin bez zwiększania goryczy.",
      tasteTarget: "jaśmin, klarowność",
      rationale: "Research wskazuje na kwiatowy profil procesu washed.",
      experiment: "Porównaj z wariantem chłodniejszym.",
      confidence: "medium",
      risk: "low",
      sourceIds: ["brave-1"],
      waterMl: 300,
      ratio: 16,
      grinderSetting: "6.5",
      temperatureC: 96,
      bloomEnabled: true,
      bloomRatio: 2,
      bloomDurationS: 35,
      pulseCount: 3,
      pulseIntervalS: 30,
    },
    {
      name: "Ethiopia Guji",
      roaster: "Palarnia XYZ",
      origin: "Ethiopia",
      region: "Guji",
      process: "washed",
      roastLevel: "light",
      tastingNotes: ["jaśmin"],
      provenance: { name: "observed", roastLevel: "observed" },
    },
  );

  assert.equal(result.recipe.doseG, 18.8);
  assert.equal(result.recipe.ratio, 16);
  assert.equal(result.recipe.grinder.setting, "6.5");
  assert.equal(result.recipe.aiden.temperatureC, 96);
  assert.equal(result.hypothesis, "Wyższa temperatura wydobędzie jaśmin bez zwiększania goryczy.");
  assert.match(result.assumptions.join(" "), /300 ml/);
});

test("preserves an LLM temperature curve in the Aiden payload", async () => {
  const result = normalizeRecipeCandidate({
    title: "Burundi C", variation: "rosnąca temperatura", primaryLever: "temperature" as const, predictedCup: "Więcej słodyczy niż w wariancie bazowym.", falsifiedIf: "Kwaśno i pusto mimo wyższej temperatury.", hypothesis: "Więcej słodyczy i body.",
    tasteTarget: "śliwka i miód", rationale: "Eksperyment z temperaturą.", experiment: "Porównaj z baseline.",
    confidence: "medium", risk: "medium", sourceIds: [], waterMl: 235, ratio: 15.67,
    grinderSetting: "4.9", temperatureC: 92, pulseTemperaturesC: [93, 95, 96],
    bloomEnabled: true, bloomRatio: 2, bloomDurationS: 45, pulseCount: 3, pulseIntervalS: 30,
  }, { name: "Burundi Burunga", tastingNotes: ["śliwka"], provenance: {} });

  const mapped = await mapRecipeToAiden(result.recipe, "Burundi Burunga");
  assert.equal(mapped.payload.bloomTemperature, 92);
  assert.deepEqual(mapped.payload.ssPulseTemperatures, [93, 95, 96]);
  assert.match(result.assumptions.join(" "), /93 → 95 → 96/);
});

test("sour feedback suggests a finer next setting without mutating the recipe", () => {
  const adjustment = suggestDialInAdjustment(
    { rawText: "Trochę za kwaśna i wodnista", acidity: "high" },
    "6.5",
  );

  assert.deepEqual(adjustment, {
    reason: "too_sour",
    direction: "finer",
    fromSetting: "6.5",
    toSetting: "6.2",
    confidence: "high",
    alternatives: adjustment?.alternatives,
  });
  assert.ok(adjustment?.alternatives.some((alternative) => alternative.lever === "temperature"));
});

test("guardrail rejects an Opus setting outside its physical range", () => {
  assert.throws(
    () => normalizeRecipeCandidate({
      title: "Poza zakresem", variation: "bad", primaryLever: "temperature" as const, predictedCup: "Więcej słodyczy niż w wariancie bazowym.", falsifiedIf: "Kwaśno i pusto mimo wyższej temperatury.", hypothesis: "h", tasteTarget: "t", rationale: "r", experiment: "e",
      confidence: "low", risk: "high", sourceIds: [], waterMl: 300, ratio: 16, grinderSetting: "12",
      temperatureC: 94, bloomEnabled: true, bloomRatio: 2, bloomDurationS: 35, pulseCount: 3, pulseIntervalS: 30,
    }, { name: "Guji", tastingNotes: [], provenance: {} }),
    /poza zakresem/i,
  );
});

test("guardrail normalizes a descriptive Opus setting from the host agent", () => {
  const result = normalizeRecipeCandidate({
    title: "Opisowe ustawienie", variation: "agent label", primaryLever: "temperature" as const, predictedCup: "Więcej słodyczy niż w wariancie bazowym.", falsifiedIf: "Kwaśno i pusto mimo wyższej temperatury.", hypothesis: "h", tasteTarget: "t", rationale: "r", experiment: "e",
    confidence: "medium", risk: "low", sourceIds: [], waterMl: 300, ratio: 16,
    grinderSetting: "Fellow Opus 2 — ustawienie startowe: 4.8 (drobniej)",
    temperatureC: 94, bloomEnabled: true, bloomRatio: 2, bloomDurationS: 35, pulseCount: 3, pulseIntervalS: 30,
  }, { name: "Guji", tastingNotes: [], provenance: {} });

  assert.equal(result.recipe.grinder.setting, "4.8");
  assert.match(result.assumptions.join(" "), /Znormalizowano/);
});

test("negated sourness is not read as sour feedback", () => {
  const adjustment = suggestDialInAdjustment({ rawText: "Nie jest kwaśna, ale gorzka na końcu" }, "6");
  assert.equal(adjustment?.reason, "too_bitter");
  assert.equal(adjustment?.toSetting, "6.3");
});

test("batch pulses follow the direction of the single-serve temperature curve", async () => {
  const result = normalizeRecipeCandidate({
    title: "Malejący", variation: "malejąca temperatura", primaryLever: "temperature" as const, predictedCup: "Więcej słodyczy niż w wariancie bazowym.", falsifiedIf: "Kwaśno i pusto mimo wyższej temperatury.", hypothesis: "h", tasteTarget: "t",
    rationale: "r", experiment: "e", confidence: "medium", risk: "medium", sourceIds: [], waterMl: 300, ratio: 16,
    grinderSetting: "6", temperatureC: 96, pulseTemperaturesC: [96, 93, 90],
    bloomEnabled: true, bloomRatio: 2, bloomDurationS: 40, pulseCount: 3, pulseIntervalS: 30,
  }, { name: "Guji", tastingNotes: [], provenance: {} });
  const mapped = await mapRecipeToAiden(result.recipe, "Guji");
  assert.deepEqual(mapped.payload.batchPulseTemperatures, [96, 90]);
  assert.equal(mapped.payload.batchPulsesNumber, 2);
});
