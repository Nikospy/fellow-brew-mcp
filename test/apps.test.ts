import assert from "node:assert/strict";
import { test } from "node:test";
import {
  brewCardView,
  coffeeHistoryView,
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

test("feedbackTags reads taste dimensions from structured feedback", () => {
  assert.deepEqual(feedbackTags({ acidity: 4, bitterness: 2, overall: "juicy" }), ["acidity 4", "bitterness 2", "overall: juicy"]);
  assert.deepEqual(feedbackTags(null), []);
  assert.deepEqual(feedbackTags("sour"), []);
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

test("coffeeHistoryView maps runs and computes the summary", () => {
  const view = coffeeHistoryView(
    { id: "c1", name: "Guji" },
    "identity",
    [{ recipeId: "r1", title: "Grind finer", status: "applied", selected: true, brewRuns: 2, createdAt: "2026-12-01T00:00:00Z", primaryLever: "grind", params: {} }],
    [
      { brewRunId: "b1", recipeId: "r1", createdAt: "2026-12-02T00:00:00Z", actualGrinderSetting: "4.5", waterMl: 300, doseG: 18, rating: 5, feedbackRawText: "sweet", feedback: { acidity: 4 } },
      { brewRunId: "b2", recipeId: "r1", createdAt: "2026-12-03T00:00:00Z", actualGrinderSetting: "5", rating: 2, adjustmentDirection: "finer", adjustmentToSetting: "4.5", adjustmentReason: "bitter" },
      { brewRunId: "b3", recipeId: "r1", createdAt: "2026-12-04T00:00:00Z", rating: null },
    ],
    [{ recipeId: "r1", title: null, appliedAt: "2026-12-05T00:00:00Z" }],
    "2026-12-09T10:00:00Z",
  );
  assert.equal(view.runs.length, 3);
  assert.equal(view.runs[0].feedbackTags?.[0], "acidity 4");
  assert.equal(view.runs[1].adjustment?.to, "4.5");
  assert.equal(view.runs[2].rating, null);
  assert.match(viewSummary(view), /best 5\/5/);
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
