import type { BrewLever, BrewRecipe, RecipeProposal } from "../domain.ts";
import { ToolError } from "../errors.ts";

/**
 * Smallest change of one lever that a person can reliably taste in the cup.
 * Two proposals that cross none of these thresholds are the same experiment.
 * The local data from 2026-08 to 2026-11 showed sets that differed only by
 * 1 °C, which the instruction's own sources say has little sensory effect.
 */
export const PERCEPTIBLE = {
  grind: 0.5,
  ratio: 1,
  temperatureC: 3,
  pulseCount: 1,
  pulseIntervalS: 10,
  bloomDurationS: 15,
  bloomRatio: 1,
} as const;

export type ComparableRecipe = Pick<BrewRecipe, "ratio" | "grinder" | "aiden">;

function grind(recipe: ComparableRecipe) {
  return Number(recipe.grinder.setting.replace(",", "."));
}

function temperatures(recipe: ComparableRecipe) {
  const pulses = recipe.aiden.pulseTemperaturesC ?? Array(recipe.aiden.pulseCount).fill(recipe.aiden.temperatureC);
  return [recipe.aiden.temperatureC, ...pulses];
}

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function temperatureDistance(a: ComparableRecipe, b: ComparableRecipe) {
  const left = temperatures(a);
  const right = temperatures(b);
  const meanDiff = Math.abs(mean(left) - mean(right));
  if (left.length !== right.length) return meanDiff;
  const pointwise = Math.max(...left.map((value, index) => Math.abs(value - right[index])));
  return Math.max(meanDiff, pointwise);
}

/** Levers on which the two recipes differ by at least the perceptible threshold. */
export function perceptibleDifferences(a: ComparableRecipe, b: ComparableRecipe): BrewLever[] {
  const levers: BrewLever[] = [];
  const grindDiff = Math.abs(grind(a) - grind(b));
  if (Number.isFinite(grindDiff) && grindDiff >= PERCEPTIBLE.grind - 1e-9) levers.push("grind");
  if (Math.abs(a.ratio - b.ratio) >= PERCEPTIBLE.ratio - 1e-9) levers.push("ratio");
  if (temperatureDistance(a, b) >= PERCEPTIBLE.temperatureC - 1e-9) levers.push("temperature");
  if (
    Math.abs(a.aiden.pulseCount - b.aiden.pulseCount) >= PERCEPTIBLE.pulseCount ||
    Math.abs(a.aiden.pulseIntervalS - b.aiden.pulseIntervalS) >= PERCEPTIBLE.pulseIntervalS
  ) levers.push("agitation");
  if (
    a.aiden.bloomEnabled !== b.aiden.bloomEnabled ||
    Math.abs(a.aiden.bloomDurationS - b.aiden.bloomDurationS) >= PERCEPTIBLE.bloomDurationS ||
    Math.abs(a.aiden.bloomRatio - b.aiden.bloomRatio) >= PERCEPTIBLE.bloomRatio - 1e-9
  ) levers.push("bloom");
  return levers;
}

export type PreviousRecipe = { recipeId: string; title: string | null; recipe: ComparableRecipe };

const THRESHOLDS_TEXT =
  `młynek ≥${PERCEPTIBLE.grind}, ratio ≥${PERCEPTIBLE.ratio}, temperatura ≥${PERCEPTIBLE.temperatureC}°C ` +
  `(średnia albo w którymkolwiek pulsie), liczba pulsów ≥${PERCEPTIBLE.pulseCount} albo odstęp ≥${PERCEPTIBLE.pulseIntervalS} s, ` +
  `bloom ≥${PERCEPTIBLE.bloomDurationS} s albo bloomRatio ≥${PERCEPTIBLE.bloomRatio}`;

/**
 * Rejects a set in which two proposals would taste the same; returns warnings
 * for softer problems (declared lever not actually changed, repeated lever,
 * a proposal identical to an earlier recipe for this coffee).
 */
export function checkProposalSet(proposals: RecipeProposal[], previous: PreviousRecipe[] = []) {
  const tooSimilar: Array<{ a: string; b: string }> = [];
  for (let i = 0; i < proposals.length; i += 1) {
    for (let j = i + 1; j < proposals.length; j += 1) {
      if (!perceptibleDifferences(proposals[i].recipe, proposals[j].recipe).length) {
        tooSimilar.push({ a: proposals[i].title, b: proposals[j].title });
      }
    }
  }
  if (tooSimilar.length) {
    throw new ToolError(
      "PROPOSAL_SET_TOO_SIMILAR",
      `Część propozycji da w filiżance ten sam smak: ${tooSimilar.map((pair) => `„${pair.a}” i „${pair.b}”`).join("; ")}.`,
      { pairs: tooSimilar, perceptibleThresholds: PERCEPTIBLE },
      true,
      [
        `Każda para propozycji musi się różnić przynajmniej jedną dźwignią o próg: ${THRESHOLDS_TEXT}.`,
        "Zmień zestaw (połącz albo zastąp podobne propozycje inną hipotezą), nie obchodź progu o 0,1.",
      ],
    );
  }

  const setWarnings: string[] = [];
  const perProposal: string[][] = proposals.map(() => []);
  const baselines = proposals.filter((proposal) => proposal.primaryLever === "baseline").length;
  if (baselines > 1) setWarnings.push(`Zestaw ma ${baselines} propozycje baseline; baseline powinien być najwyżej jeden.`);

  const leverCounts = new Map<BrewLever, number>();
  for (const proposal of proposals) leverCounts.set(proposal.primaryLever, (leverCounts.get(proposal.primaryLever) ?? 0) + 1);
  for (const [lever, count] of leverCounts) {
    if (lever !== "baseline" && count > 1) setWarnings.push(`Dźwignia ${lever} jest główną w ${count} propozycjach; zestaw bada mniej hipotez, niż ma propozycji.`);
  }

  proposals.forEach((proposal, index) => {
    if (proposal.primaryLever !== "baseline") {
      const changed = proposals.some((other, otherIndex) =>
        otherIndex !== index && perceptibleDifferences(proposal.recipe, other.recipe).includes(proposal.primaryLever),
      );
      if (!changed) perProposal[index].push(`Deklarowana dźwignia ${proposal.primaryLever} nie różni się wyczuwalnie od żadnej innej propozycji w zestawie.`);
    }
    for (const earlier of previous) {
      if (!perceptibleDifferences(proposal.recipe, earlier.recipe).length) {
        perProposal[index].push(`Powtarza wcześniejszą recepturę ${earlier.recipeId}${earlier.title ? ` („${earlier.title}”)` : ""} dla tej kawy.`);
        break;
      }
    }
  });

  return { setWarnings, perProposal };
}
