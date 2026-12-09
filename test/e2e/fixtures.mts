import { coffeeHistoryView } from "../../src/apps/builders.ts";

/** Fixture view payloads for the preview-mode e2e tests. */
export const brewCard = {
  view: "brew-card",
  generatedAt: "2026-12-09T10:00:00Z",
  coffee: { id: "c1", name: "Guji Ethiopia", roaster: "Test Roastery", origin: "Guji, Ethiopia", tastingNotes: ["blueberry", "jasmine"] },
  recipe: {
    recipeId: "r1",
    title: "Grind finer, cooler bloom",
    status: "draft",
    selected: false,
    brewRuns: 0,
    createdAt: "2026-12-09T09:00:00Z",
    primaryLever: "grind",
    hypothesis: "Finer grind raises extraction and lifts sweetness.",
    predictedCup: "More blueberry sweetness, slightly heavier body than baseline.",
    falsifiedIf: "If the cup turns drying and bitter, the baseline was already at the extraction ceiling.",
    tasteTarget: "Blueberry-forward, tea-like body",
    confidence: "medium",
    risk: "low",
    params: {
      waterMl: 300, doseG: 18, ratio: 16.7, grinderSetting: "4.5",
      bloomTemperatureC: 92, pulseTemperaturesC: [92, 90], bloomEnabled: true,
      bloomRatio: 2.5, bloomDurationS: 30, pulseCount: 2, pulseIntervalS: 45,
    },
  },
  apply: { recipeId: "r1", note: "Confirm, then coffee_apply_recipe." },
};

/** Built from rows shaped exactly like getHistory() output (snake_case + `feedback`), not by hand. */
export const coffeeHistory = coffeeHistoryView(
  { id: "c1", name: "Guji Ethiopia", roaster: "Test Roastery", origin: "Guji, Ethiopia", process: "washed" },
  "identity",
  [
    { recipeId: "r1", title: "Grind finer", status: "applied", selected: true, brewRuns: 5, createdAt: "2026-12-01T00:00:00Z", primaryLever: "grind", params: {} },
    { recipeId: "r2", title: "Baseline", status: "draft", selected: false, brewRuns: 0, createdAt: "2026-12-02T00:00:00Z", primaryLever: "baseline", params: {} },
  ],
  [
    { brewRunId: "b6", recipe_id: "r1", created_at: "2026-12-08T00:00:00Z", actual_grinder_setting: "4.4", brew_time_s: 168, water_ml: 300, dose_g: 18, rating: 5, feedback: { rawText: "Sweet, juicy, best so far.", acidity: "high", body: "medium", bitterness: "low", clarity: "high" } },
    { brewRunId: "b5", recipe_id: "r1", created_at: "2026-12-07T00:00:00Z", actual_grinder_setting: "4.9", brew_time_s: 170, water_ml: 300, dose_g: 18, rating: 4, feedback: { rawText: "Bright, slightly sharp at the end.", acidity: "high", body: "light", bitterness: "none" } },
    { brewRunId: "b4", recipe_id: "r1", created_at: "2026-12-06T00:00:00Z", actual_grinder_setting: "6.2", brew_time_s: 181, water_ml: 300, dose_g: 18, rating: 2, feedback: { rawText: "Bitter and drying.", acidity: "low", body: "heavy", bitterness: "high", clarity: "low" }, adjustmentDirection: "finer", adjustmentToSetting: "5.4", adjustmentReason: "bitter finish" },
    { brewRunId: "b3", recipe_id: "r1", created_at: "2026-12-05T00:00:00Z", actual_grinder_setting: "5.4", brew_time_s: 175, water_ml: 300, dose_g: 18, rating: 3, feedback: { rawText: "Balanced but flat.", acidity: "medium", body: "medium", bitterness: "low" }, adjustmentDirection: "finer", adjustmentToSetting: "4.9", adjustmentReason: "flat" },
    { brewRunId: "b2", recipe_id: "r1", created_at: "2026-12-04T00:00:00Z", actual_grinder_setting: "4.0", brew_time_s: 160, water_ml: 300, dose_g: 18, rating: null },
  ],
  [],
  "2026-12-09T10:00:00Z",
);

export const pendingFeedback = {
  view: "pending-feedback",
  generatedAt: "2026-12-09T10:00:00Z",
  recipes: [
    { recipeId: "r1", title: "Grind finer", coffeeId: "c1", coffeeName: "Guji Ethiopia", grinderSetting: "4.5", appliedAt: "2026-12-07T10:00:00Z", ageDays: 2 },
  ],
  note: "Ask the user how each brew tasted.",
};
