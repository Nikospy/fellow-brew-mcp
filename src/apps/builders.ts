/**
 * View payloads for the MCP Apps UI. Every show tool returns one of these as
 * structuredContent; the single app.html resource renders it in the chat.
 * Pure functions over the store rows so they are unit-testable without D1.
 */

export type ViewPayload =
  | BrewCardView
  | CoffeeHistoryView
  | PendingFeedbackView;

export type BrewCardView = {
  view: "brew-card";
  generatedAt: string;
  coffee: { id: string; name: string; roaster?: string | null; origin?: string | null; tastingNotes?: string[] };
  recipe: {
    recipeId: string;
    title: string;
    status: string;
    selected: boolean;
    brewRuns: number;
    createdAt: string;
    primaryLever: string | null;
    hypothesis: string | null;
    predictedCup?: string | null;
    falsifiedIf?: string | null;
    tasteTarget?: string | null;
    confidence?: string | null;
    risk?: string | null;
    warnings?: string[];
    params: {
      waterMl: number;
      doseG: number;
      ratio: number;
      grinderSetting: string;
      bloomTemperatureC: number;
      pulseTemperaturesC: number[];
      bloomEnabled: boolean;
      bloomRatio: number;
      bloomDurationS: number;
      pulseCount: number;
      pulseIntervalS: number;
    };
  };
  apply: { recipeId: string; note: string };
};

export type BrewHistoryRun = {
  brewRunId: string;
  recipeId: string;
  recipeTitle?: string | null;
  createdAt: string;
  grinderSetting: string | null;
  recipeGrinderSetting?: string | null;
  waterMl?: number | null;
  doseG?: number | null;
  brewTimeS?: number | null;
  rating: number | null;
  feedbackText?: string | null;
  feedbackTags?: string[];
  cups?: CupValue[];
  adjustment?: { direction: string; from: string | null; to: string | null; reason: string | null } | null;
};

export type CoffeeHistoryView = {
  view: "coffee-history";
  generatedAt: string;
  coffeeId: string;
  name: string;
  roaster?: string | null;
  origin?: string | null;
  process?: string | null;
  tastingNotes?: string[];
  matchedBy: "coffeeId" | "identity" | "none";
  proposals: {
    recipeId: string;
    title: string | null;
    status: string;
    selected: boolean;
    brewRuns: number;
    createdAt: string;
    primaryLever: string | null;
    params: Record<string, unknown>;
  }[];
  runs: BrewHistoryRun[];
  unratedApplied: { recipeId: string; title: string | null; appliedAt: string }[];
  ratingScale: { min: number; max: number };
};

export type PendingFeedbackView = {
  view: "pending-feedback";
  generatedAt: string;
  recipes: {
    recipeId: string;
    title: string | null;
    coffeeId: string;
    coffeeName: string;
    grinderSetting: string;
    appliedAt: string;
    ageDays: number;
  }[];
  note: string;
};

export class ViewInputError extends Error {}

/** The single HTML resource every view renders in, and the show_* tools that open it. */
export const UI_URI = "ui://fellow-brew/app.html";
export const VIEW_TOOL_NAMES = ["brew_show_recipe", "brew_show_coffee", "brew_show_pending_feedback"] as const;

type Row = Record<string, unknown>;

const str = (row: Row, key: string): string => String(row[key] ?? "");
const num = (row: Row, key: string): number | null =>
  row[key] === null || row[key] === undefined ? null : Number(row[key]);

/** Parse a grinder setting like "4.5 (medium-fine)" or "7" into its numeric part. */
export function grinderNumber(setting: string | null | undefined): number | null {
  if (!setting) return null;
  const match = /(\d+(?:[.,]\d+)?)/.exec(setting.replace(",", "."));
  return match ? Number(match[1]) : null;
}

/** Taste axes of the recorded feedback (feedbackSchema: word scales), normalised to 0..1 for the cup grid. */
const CUP_AXES = [
  ["acidity", "Acidity", ["low", "medium", "high"]],
  ["sweetness", "Sweetness", ["low", "medium", "high"]],
  ["body", "Body", ["light", "medium", "heavy"]],
  ["bitterness", "Bitterness", ["none", "low", "medium", "high"]],
  ["clarity", "Clarity", ["low", "medium", "high"]],
] as const;

export type CupValue = { axis: string; label: string; level: number; word: string };

export function cups(feedback: unknown): CupValue[] {
  if (!feedback || typeof feedback !== "object") return [];
  const f = feedback as Record<string, unknown>;
  const out: CupValue[] = [];
  for (const [key, label, words] of CUP_AXES) {
    const word = f[key];
    if (typeof word !== "string") continue;
    const index = words.indexOf(word as never);
    if (index < 0) continue;
    out.push({ axis: key, label, level: (index + 1) / words.length, word });
  }
  return out;
}

export function feedbackTags(feedback: unknown): string[] {
  return cups(feedback).map((c) => `${c.label.toLowerCase()} ${c.word}`);
}

export function brewCardView(coffee: BrewCardView["coffee"], recipe: BrewCardView["recipe"], now = new Date().toISOString()): BrewCardView {
  return {
    view: "brew-card",
    generatedAt: now,
    coffee,
    recipe,
    apply: {
      recipeId: recipe.recipeId,
      note: "Confirm with the user, then call coffee_apply_recipe with this recipeId. It writes the profile to Aiden but does not start a brew.",
    },
  };
}

export function coffeeHistoryView(
  coffee: { id: string; name: string; roaster?: string | null; origin?: string | null; process?: string | null; tastingNotes?: string[] },
  matchedBy: CoffeeHistoryView["matchedBy"],
  proposals: CoffeeHistoryView["proposals"],
  runRows: Row[],
  unratedApplied: CoffeeHistoryView["unratedApplied"],
  now = new Date().toISOString(),
): CoffeeHistoryView {
  const runs: BrewHistoryRun[] = runRows.map((row) => ({
    brewRunId: str(row, "brewRunId"),
    recipeId: str(row, "recipeId"),
    recipeTitle: (row.recipeTitle as string | null) ?? null,
    createdAt: str(row, "created_at"),
    grinderSetting: (row.actual_grinder_setting as string | null) ?? (row.recipeGrinderSetting as string | null) ?? null,
    recipeGrinderSetting: (row.recipeGrinderSetting as string | null) ?? null,
    waterMl: num(row, "water_ml"),
    doseG: num(row, "dose_g"),
    brewTimeS: num(row, "brew_time_s"),
    rating: num(row, "rating"),
    feedbackText: ((row.feedback as { rawText?: string } | null)?.rawText ?? null) as string | null,
    feedbackTags: feedbackTags(row.feedback),
    cups: cups(row.feedback),
    adjustment: row.adjustmentDirection || row.adjustmentToSetting
      ? {
          direction: String(row.adjustmentDirection ?? ""),
          from: (row.adjustmentFromSetting as string | null) ?? null,
          to: (row.adjustmentToSetting as string | null) ?? null,
          reason: (row.adjustmentReason as string | null) ?? null,
        }
      : null,
  }));
  return {
    view: "coffee-history",
    generatedAt: now,
    coffeeId: coffee.id,
    name: coffee.name,
    roaster: coffee.roaster ?? null,
    origin: coffee.origin ?? null,
    process: coffee.process ?? null,
    tastingNotes: coffee.tastingNotes ?? [],
    matchedBy,
    proposals,
    runs,
    unratedApplied,
    ratingScale: { min: 1, max: 5 },
  };
}

export function pendingFeedbackView(rows: { recipeId: string; title: string | null; coffeeId: string; coffeeName: string; grinderSetting: string; appliedAt: string }[], now = new Date().toISOString()): PendingFeedbackView {
  const msDay = 86_400_000;
  return {
    view: "pending-feedback",
    generatedAt: now,
    recipes: rows.map((row) => ({
      ...row,
      ageDays: Math.max(0, Math.floor((Date.parse(now) - Date.parse(row.appliedAt || now)) / msDay)),
    })),
    note: "Ask the user how each brew tasted, then call coffee_record_brew per brew. Ratings drive the next proposal set.",
  };
}

export function viewSummary(view: ViewPayload): string {
  switch (view.view) {
    case "brew-card": {
      const p = view.recipe.params;
      const lever = view.recipe.primaryLever ? ` Lever under test: ${view.recipe.primaryLever}.` : "";
      return `Recipe "${view.recipe.title}" for ${view.coffee.name}: ${p.doseG}g at 1:${p.ratio} (${p.waterMl}ml), grind ${p.grinderSetting}, bloom ${p.bloomTemperatureC}°C, ${p.pulseCount} pulses.${lever} Interactive card is shown in the chat. To brew it: confirm with the user, then coffee_apply_recipe.`;
    }
    case "coffee-history": {
      const rated = view.runs.filter((r) => r.rating !== null);
      const best = rated.reduce<BrewHistoryRun | null>((top, r) => (!top || (r.rating ?? 0) > (top.rating ?? 0) ? r : top), null);
      return `${view.name}: ${view.proposals.length} proposals, ${view.runs.length} recorded brews (${rated.length} rated${best ? `, best ${best.rating}/5 at grind ${best.grinderSetting ?? "?"}` : ""}), ${view.unratedApplied.length} awaiting feedback. Interactive history is shown in the chat.`;
    }
    case "pending-feedback":
      return view.recipes.length
        ? `${view.recipes.length} brew(s) applied to Aiden without a recorded taste rating${view.recipes[0]?.coffeeName ? ` (latest: ${view.recipes[0].coffeeName})` : ""}. Interactive checklist is shown in the chat. Ask the user how they tasted, then coffee_record_brew.`
        : "Nothing is waiting for feedback — every applied recipe has a recorded brew.";
  }
}
