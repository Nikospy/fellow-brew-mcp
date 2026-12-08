import type { BrewLever, Feedback } from "../domain";

export type DialInReason = "too_sour" | "too_bitter" | "too_weak" | "too_heavy";

export type LeverAlternative = { lever: BrewLever; change: string };

export type DialInAdjustment = {
  reason: DialInReason;
  direction: "finer" | "coarser";
  fromSetting: string;
  toSetting: string;
  confidence: "low" | "medium" | "high";
  /** Other levers worth testing for the same symptom; the agent picks one per experiment. */
  alternatives: LeverAlternative[];
};

const ALTERNATIVES: Record<DialInReason, LeverAlternative[]> = {
  too_sour: [
    { lever: "temperature", change: "+3°C w bloomie i pulsach" },
    { lever: "agitation", change: "+1 puls albo dłuższy odstęp (+10–15 s), czyli dłuższy kontakt" },
    { lever: "bloom", change: "dłuższy bloom (+15 s), jeśli kawa jest świeżo palona" },
  ],
  too_weak: [
    { lever: "ratio", change: "ciaśniejsze ratio o 1 (np. 1:17 → 1:16)" },
    { lever: "temperature", change: "+3°C" },
  ],
  too_bitter: [
    { lever: "temperature", change: "−3°C, szczególnie w ostatnich pulsach" },
    { lever: "agitation", change: "−1 puls albo krótszy odstęp" },
    { lever: "ratio", change: "luźniejsze ratio o 1, jeśli napar jest też ciężki" },
  ],
  too_heavy: [
    { lever: "ratio", change: "luźniejsze ratio o 1 (np. 1:15 → 1:16)" },
    { lever: "agitation", change: "−1 puls" },
  ],
};

function includesAny(text: string, words: string[]) {
  return words.some((word) => text.includes(word));
}

/** True when a word appears and is not negated ("nie jest kwaśna", "bez goryczy", "not sour"). */
function mentions(text: string, stems: string[]) {
  return stems.some((stem) => {
    let index = text.indexOf(stem);
    while (index !== -1) {
      const before = text.slice(Math.max(0, index - 12), index);
      if (!/(nie(?: jest| byla| była| bylo| było)?|bez|not|no)\s+$/.test(before)) return true;
      index = text.indexOf(stem, index + stem.length);
    }
    return false;
  });
}

function moveSetting(setting: string, direction: "finer" | "coarser") {
  const value = Number(setting.replace(",", "."));
  if (!Number.isFinite(value)) return setting;
  const next = value + (direction === "finer" ? -0.3 : 0.3);
  return String(Number(Math.max(1, Math.min(11, next)).toFixed(1)));
}

function build(reason: DialInReason, direction: "finer" | "coarser", fromSetting: string, confidence: "medium" | "high"): DialInAdjustment {
  return { reason, direction, fromSetting, toSetting: moveSetting(fromSetting, direction), confidence, alternatives: ALTERNATIVES[reason] };
}

export function suggestDialInAdjustment(feedback: Feedback, fromSetting: string): DialInAdjustment | null {
  const text = feedback.rawText.toLocaleLowerCase();
  const confidence = feedback.acidity || feedback.bitterness || feedback.body ? "high" : "medium";
  const sour = feedback.acidity === "high" || mentions(text, ["kwaś", "kwas", "sour"]);
  const weak = mentions(text, ["wodnist", "watery", "pusta", "puste", "weak"]);
  const bitter = feedback.bitterness === "high" || mentions(text, ["gorz", "bitter", "ściąg", "sucha", "suche"]);
  const heavy = feedback.body === "heavy" || mentions(text, ["ciężka", "ciężkie", "heavy", "mulist", "mętn"]);

  // Structured fields win over free text when both point somewhere.
  if (sour && !(feedback.bitterness === "high" && feedback.acidity !== "high")) return build("too_sour", "finer", fromSetting, confidence);
  if (bitter) return build("too_bitter", "coarser", fromSetting, confidence);
  if (weak && !includesAny(text, ["mocn", "strong"])) return build("too_weak", "finer", fromSetting, confidence);
  if (heavy) return build("too_heavy", "coarser", fromSetting, confidence);
  return null;
}
