import { recipeProposalCandidateSchema, type CoffeeCard, type HistoryHint, type RecipeProposal, type RecipeProposalCandidate } from "../domain.ts";
import { ToolError } from "../errors.ts";

function round(value: number, digits: number) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeOpusSetting(raw: string) {
  const match = raw.trim().match(/(\d+(?:[.,]\d+)?)\s*(?:\([^)]*\))?\s*$/);
  if (!match) {
    throw new ToolError("PROPOSAL_INVALID", "Nie znaleziono liczbowego ustawienia Fellow Opus 2.", { grinderSetting: raw });
  }
  const numeric = Number(match[1].replace(",", "."));
  if (!Number.isFinite(numeric) || numeric < 1 || numeric > 11) {
    throw new ToolError("PROPOSAL_INVALID", "Ustawienie Fellow Opus 2 jest poza zakresem 1-11.", { grinderSetting: raw });
  }
  return { numeric, text: String(numeric) };
}

export function normalizeRecipeCandidate(
  candidate: RecipeProposalCandidate,
  coffee: CoffeeCard,
  history: HistoryHint[] = [],
): RecipeProposal {
  const parsed = recipeProposalCandidateSchema.safeParse(candidate);
  if (!parsed.success) throw new ToolError("PROPOSAL_INVALID", "Propozycja LLM nie przeszła walidacji zakresów.", { issues: parsed.error.issues.slice(0, 5) });
  const value = parsed.data;
  const grinderSetting = normalizeOpusSetting(value.grinderSetting);
  const ratio = round(value.ratio, 2);
  const waterMl = value.waterMl;
  const pulseTemperaturesC = value.pulseTemperaturesC ?? Array(value.pulseCount).fill(value.temperatureC);
  const last = history[0];
  const warnings: string[] = [];
  const assumptions = [
    `LLM zaproponował ${waterMl} ml wody i ratio ${ratio}; dawkę obliczono deterministycznie.`,
    "Ustawienie młynka pozostaje hipotezą do sprawdzenia w filiżance.",
  ];

  if (!coffee.roastLevel) warnings.push("Brak poziomu palenia w CoffeeCard; parametry opierają się wyłącznie na diagnozie agenta.");
  if (!coffee.roastDate) warnings.push("Brak daty palenia; nie wywnioskowano jej.");
  if (Object.values(coffee.provenance).some((value) => value === "unknown")) {
    warnings.push("Część danych CoffeeCard ma pochodzenie unknown.");
  }
  if (history.length) {
    assumptions.push("Uwzględniono wcześniejszy przebieg tej samej kawy.");
  } else {
    assumptions.push("Nie znaleziono wcześniejszego przebiegu tej samej kawy.");
  }

  if (last?.suggestedNextSetting && last.suggestedNextSetting !== grinderSetting.text) {
    warnings.push(`Historia sugeruje młynek ${last.suggestedNextSetting}, ale ta propozycja świadomie testuje ${grinderSetting.text}.`);
  }
  if (value.grinderSetting.trim() !== grinderSetting.text) {
    assumptions.push(`Znormalizowano opis ustawienia młynka do ${grinderSetting.text}.`);
  }
  if (value.pulseTemperaturesC) {
    assumptions.push(`Zachowano temperatury kolejnych pulsów: ${pulseTemperaturesC.join(" → ")}°C.`);
  }

  return {
    title: value.title,
    variation: value.variation,
    primaryLever: value.primaryLever,
    hypothesis: value.hypothesis,
    tasteTarget: value.tasteTarget,
    predictedCup: value.predictedCup,
    falsifiedIf: value.falsifiedIf,
    rationale: value.rationale,
    experiment: value.experiment,
    risk: value.risk,
    sourceIds: value.sourceIds,
    recipe: {
      waterMl,
      doseG: round(waterMl / ratio, 1),
      ratio,
      grinder: {
        model: "Fellow Opus 2",
        setting: grinderSetting.text,
        type: history.length ? "adjusted" : "initial",
        confidence: value.confidence === "high" ? "high" : history.length ? "medium" : "starting_point",
      },
      aiden: {
        temperatureC: value.temperatureC,
        bloomEnabled: value.bloomEnabled,
        bloomRatio: value.bloomRatio,
        bloomDurationS: value.bloomDurationS,
        pulseCount: value.pulseCount,
        pulseIntervalS: value.pulseIntervalS,
        pulseTemperaturesC,
      },
    },
    warnings,
    assumptions,
    confidence: value.confidence,
  };
}
