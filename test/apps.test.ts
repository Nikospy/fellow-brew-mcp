import assert from "node:assert/strict";
import { test } from "node:test";
import {
  brewCardView,
  coffeeHistoryView,
  cups,
  feedbackTags,
  grinderNumber,
  pendingFeedbackView,
  UI_URI,
  viewSummary,
  VIEW_TOOL_NAMES,
} from "../src/apps/builders.ts";

test("grinderNumber parses labelled and decimal settings", () => {
  assert.equal(grinderNumber("4.5 (medium-fine)"), 4.5);
  assert.equal(grinderNumber("7"), 7);
  assert.equal(grinderNumber("6,5 clicks"), 6.5);
  assert.equal(grinderNumber(""), null);
  assert.equal(grinderNumber(null), null);
});

test("cups read the word scales of feedbackSchema and feedbackTags names them", () => {
  const values = cups({ acidity: "high", body: "heavy", bitterness: "none", clarity: "low", rawText: "x" });
  assert.deepEqual(values.map((c) => [c.axis, c.level]), [["acidity", 1], ["body", 1], ["bitterness", 0.25], ["clarity", 1 / 3]]);
  assert.deepEqual(feedbackTags({ acidity: "high", sweetness: 9 }), ["acidity high"]);
  assert.deepEqual(feedbackTags(null), []);
});

test("brewCardView carries the recipe and the apply handoff", () => {
  const view = brewCardView(
    { id: "c1", name: "Guji" },
    {
      recipeId: "r1",
      title: "Grind finer",
      status: "draft",
      selected: false,
      brewRuns: 0,
      createdAt: "",
      primaryLever: "grind",
      hypothesis: "Finer grind raises extraction.",
      params: { waterMl: 300, doseG: 18, ratio: 16.7, grinderSetting: "4.5", bloomTemperatureC: 92, pulseTemperaturesC: [92, 92], bloomEnabled: true, bloomRatio: 2.5, bloomDurationS: 30, pulseCount: 2, pulseIntervalS: 45 },
    },
    "2026-12-09T10:00:00Z",
  );
  assert.equal(view.view, "brew-card");
  assert.equal(view.apply.recipeId, "r1");
  const summary = viewSummary(view);
  assert.match(summary, /18g/);
  assert.match(summary, /grind under test|Lever under test: grind/);
});

test("coffeeHistoryView maps the D1 row as getHistory returns it (snake_case + feedback)", () => {
  const view = coffeeHistoryView(
    { id: "c1", name: "Guji" },
    "identity",
    [{ recipeId: "r1", title: "Grind finer", status: "applied", selected: true, brewRuns: 2, createdAt: "2026-12-01T00:00:00Z", primaryLever: "grind", params: {} }],
    [
      { brewRunId: "b1", recipe_id: "r1", created_at: "2026-12-02T00:00:00Z", actual_grinder_setting: "4.5", water_ml: 300, dose_g: 18, brew_time_s: 165, rating: 5, feedback: { rawText: "sweet", acidity: "high" } },
      { brewRunId: "b2", recipe_id: "r1", created_at: "2026-12-03T00:00:00Z", actual_grinder_setting: "5", recipe_grinder_setting: "5.2", rating: 2, adjustmentDirection: "finer", adjustmentToSetting: "4.5", adjustmentReason: "bitter" },
      { brewRunId: "b3", recipe_id: "r1", created_at: "2026-12-04T00:00:00Z", rating: null },
    ],
    [{ recipeId: "r1", title: null, appliedAt: "2026-12-05T00:00:00Z" }],
    "2026-12-09T10:00:00Z",
  );
  const [first, second, third] = view.runs;
  assert.equal(first.waterMl, 300);
  assert.equal(first.doseG, 18);
  assert.equal(first.brewTimeS, 165);
  assert.equal(first.grinderSetting, "4.5");
  assert.equal(first.feedbackText, "sweet");
  assert.deepEqual(first.feedbackTags, ["acidity high"]);
  assert.equal(second.adjustment?.to, "4.5");
  assert.equal(second.adjustment?.direction, "finer");
  assert.equal(third.rating, null);
  assert.deepEqual(third.feedbackTags, []);
  assert.match(viewSummary(view), /best 5\/5 at grind 4\.5/);
  assert.match(viewSummary(view), /1 awaiting feedback/);
});

test("pendingFeedbackView computes age in whole days", () => {
  const view = pendingFeedbackView(
    [{ recipeId: "r1", title: "T1", coffeeId: "c1", coffeeName: "Guji", grinderSetting: "4.5", appliedAt: "2026-12-07T10:00:00Z" }],
    "2026-12-09T10:00:00Z",
  );
  assert.equal(view.recipes[0].ageDays, 2);
  assert.match(viewSummary(view), /1 brew\(s\)/);
  assert.match(viewSummary(pendingFeedbackView([], "2026-12-09T10:00:00Z")), /Nothing is waiting/);
});

test("apps register under the ui:// resource with three show tools", () => {
  assert.equal(UI_URI, "ui://fellow-brew/app.html");
  assert.deepEqual([...VIEW_TOOL_NAMES], ["brew_show_recipe", "brew_show_coffee", "brew_show_pending_feedback"]);
});
