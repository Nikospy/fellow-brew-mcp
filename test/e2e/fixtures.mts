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

export const coffeeHistory = {
  view: "coffee-history",
  generatedAt: "2026-12-09T10:00:00Z",
  coffeeId: "c1",
  name: "Guji Ethiopia",
  roaster: "Test Roastery",
  origin: "Guji, Ethiopia",
  tastingNotes: ["blueberry"],
  matchedBy: "identity",
  proposals: [
    { recipeId: "r1", title: "Grind finer", status: "applied", selected: true, brewRuns: 3, createdAt: "2026-12-01T00:00:00Z", primaryLever: "grind", params: {} },
    { recipeId: "r2", title: "Baseline", status: "draft", selected: false, brewRuns: 0, createdAt: "2026-12-02T00:00:00Z", primaryLever: "baseline", params: {} },
  ],
  runs: [
    { brewRunId: "b1", recipeId: "r1", recipeTitle: "Grind finer", createdAt: "2026-12-05T00:00:00Z", grinderSetting: "4.5", recipeGrinderSetting: "4.5", waterMl: 300, doseG: 18, brewTimeS: 165, rating: 5, feedbackText: "Sweet, juicy, best so far.", feedbackTags: ["acidity 4"], adjustment: null },
    { brewRunId: "b2", recipeId: "r1", recipeTitle: "Grind finer", createdAt: "2026-12-04T00:00:00Z", grinderSetting: "5", recipeGrinderSetting: "5", rating: 2, feedbackText: "Bitter and drying.", feedbackTags: [], adjustment: { direction: "finer", from: "5", to: "4.5", reason: "bitter finish" } },
    { brewRunId: "b3", recipeId: "r1", recipeTitle: "Grind finer", createdAt: "2026-12-03T00:00:00Z", grinderSetting: "4.5", rating: null, feedbackText: null, feedbackTags: [], adjustment: null },
  ],
  unratedApplied: [{ recipeId: "r1", title: "Grind finer", appliedAt: "2026-12-06T00:00:00Z" }],
  ratingScale: { min: 1, max: 5 },
};

export const pendingFeedback = {
  view: "pending-feedback",
  generatedAt: "2026-12-09T10:00:00Z",
  recipes: [
    { recipeId: "r1", title: "Grind finer", coffeeId: "c1", coffeeName: "Guji Ethiopia", grinderSetting: "4.5", appliedAt: "2026-12-07T10:00:00Z", ageDays: 2 },
  ],
  note: "Ask the user how each brew tasted.",
};
