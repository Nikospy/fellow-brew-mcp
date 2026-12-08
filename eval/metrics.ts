// Program-only metrics for one proposal set. No model involved.
import { perceptibleDifferences, type ComparableRecipe } from "../src/recipe/diversity.ts";

export type SetForScoring = {
  label: string;
  recipes: Array<ComparableRecipe & { title: string; primaryLever?: string | null }>;
  sourceUrls?: string[];
};

const GENERIC = ["fellowproducts.com", "nature.com", "nih.gov", "sciencedirect.com", "wikipedia.org", "sca.coffee"];

export function scoreSet(set: SetForScoring) {
  const pairs: Array<{ a: string; b: string; levers: string[] }> = [];
  for (let i = 0; i < set.recipes.length; i += 1) {
    for (let j = i + 1; j < set.recipes.length; j += 1) {
      pairs.push({ a: set.recipes[i].title, b: set.recipes[j].title, levers: perceptibleDifferences(set.recipes[i], set.recipes[j]) });
    }
  }
  const leversMoved = new Set(pairs.flatMap((pair) => pair.levers));
  const defaultFingerprint = set.recipes.filter((recipe) =>
    recipe.aiden.bloomDurationS === 35 && recipe.aiden.pulseIntervalS === 30 && recipe.aiden.pulseCount === 3).length;
  const urls = set.sourceUrls ?? [];
  const generic = urls.filter((url) => { try { const host = new URL(url).hostname; return GENERIC.some((g) => host === g || host.endsWith(`.${g}`)); } catch { return false; } });
  return {
    label: set.label,
    proposals: set.recipes.length,
    tooSimilarPairs: pairs.filter((pair) => pair.levers.length === 0).length,
    pairs: pairs.length,
    distinctLeversMoved: leversMoved.size,
    defaultFingerprint,
    genericSourceShare: urls.length ? Math.round((generic.length / urls.length) * 100) / 100 : null,
    wouldBeRejected: pairs.some((pair) => pair.levers.length === 0),
  };
}

export function summarize(scores: ReturnType<typeof scoreSet>[]) {
  const sum = (key: "proposals" | "tooSimilarPairs" | "pairs" | "defaultFingerprint" | "distinctLeversMoved") => scores.reduce((total, score) => total + score[key], 0);
  const withSources = scores.filter((score) => score.genericSourceShare !== null);
  return {
    sets: scores.length,
    rejectedSets: scores.filter((score) => score.wouldBeRejected).length,
    tooSimilarPairs: `${sum("tooSimilarPairs")}/${sum("pairs")}`,
    meanDistinctLeversMoved: Math.round((sum("distinctLeversMoved") / scores.length) * 10) / 10,
    defaultFingerprintShare: Math.round((sum("defaultFingerprint") / sum("proposals")) * 100) / 100,
    meanGenericSourceShare: withSources.length
      ? Math.round((withSources.reduce((total, score) => total + (score.genericSourceShare ?? 0), 0) / withSources.length) * 100) / 100
      : null,
  };
}
