import { ToolError } from "../errors.ts";
import type { UpdateAidenProfileChanges, BrewRecipe } from "../domain.ts";
import type { AidenRemoteProfile } from "./aiden-client.ts";

export type AidenProfilePayload = {
  profileType: 0;
  title: string;
  ratio: number;
  bloomEnabled: boolean;
  bloomRatio: number;
  bloomDuration: number;
  bloomTemperature: number;
  ssPulsesEnabled: boolean;
  ssPulsesNumber: number;
  ssPulsesInterval: number;
  ssPulseTemperatures: number[];
  batchPulsesEnabled: boolean;
  batchPulsesNumber: number;
  batchPulsesInterval: number;
  batchPulseTemperatures: number[];
};

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeTitle(value: string) {
  const ascii = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return ascii.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 34) || "coffee";
}

export async function mapRecipeToAiden(recipe: BrewRecipe, coffeeName: string) {
  const pulseTemperatures = recipe.aiden.pulseTemperaturesC ?? Array(recipe.aiden.pulseCount).fill(recipe.aiden.temperatureC);
  if (pulseTemperatures.length !== recipe.aiden.pulseCount) {
    throw new ToolError("PROPOSAL_INVALID", "Liczba temperatur pulsów musi odpowiadać liczbie pulsów.", {
      pulseCount: recipe.aiden.pulseCount,
      pulseTemperatures: pulseTemperatures.length,
    });
  }
  const base = {
    profileType: 0 as const,
    ratio: recipe.ratio,
    bloomEnabled: recipe.aiden.bloomEnabled,
    bloomRatio: recipe.aiden.bloomRatio,
    bloomDuration: recipe.aiden.bloomDurationS,
    bloomTemperature: recipe.aiden.temperatureC,
    ssPulsesEnabled: true,
    ssPulsesNumber: recipe.aiden.pulseCount,
    ssPulsesInterval: recipe.aiden.pulseIntervalS,
    ssPulseTemperatures: pulseTemperatures,
    batchPulsesEnabled: true,
    batchPulsesNumber: 2,
    batchPulsesInterval: recipe.aiden.pulseIntervalS,
    // Batch mode keeps two pulses, but follows the direction of the single-serve curve.
    batchPulseTemperatures: [pulseTemperatures[0], pulseTemperatures[pulseTemperatures.length - 1]],
  };
  const payloadHash = await sha256Hex(JSON.stringify(base));
  const title = `CB-${payloadHash.slice(0, 8)}-${safeTitle(coffeeName)}`.slice(0, 50);
  return { payload: { ...base, title }, payloadHash, title };
}

function requiredNumber(profile: AidenRemoteProfile, field: string) {
  const value = profile[field];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ToolError("AIDEN_PROFILE_INVALID", `Profil Aiden ${String(profile.title)} nie ma poprawnego pola ${field}.`, { field });
  }
  return value;
}

function boolOrDerived(profile: AidenRemoteProfile, field: string, count: number) {
  return typeof profile[field] === "boolean" ? profile[field] as boolean : count > 0;
}

function temperatures(profile: AidenRemoteProfile, field: string, count: number) {
  const value = profile[field];
  if (!Array.isArray(value)) {
    if (count === 0) return [];
    throw new ToolError("AIDEN_PROFILE_INVALID", `Profil Aiden ${String(profile.title)} nie ma tablicy ${field}.`, { field });
  }
  const result = value.filter((item): item is number => typeof item === "number" && Number.isFinite(item));
  if (result.length !== count) {
    throw new ToolError("AIDEN_PROFILE_INVALID", `Profil Aiden ${String(profile.title)} ma niezgodne ${field}.`, { field, count });
  }
  return result;
}

export function mapRemoteProfileToAiden(profile: AidenRemoteProfile): AidenProfilePayload {
  if (typeof profile.title !== "string" || !profile.title) {
    throw new ToolError("AIDEN_PROFILE_INVALID", "Profil Aiden nie ma tytułu.");
  }
  const ssPulsesNumber = requiredNumber(profile, "ssPulsesNumber");
  const batchPulsesNumber = requiredNumber(profile, "batchPulsesNumber");
  return {
    profileType: 0,
    title: profile.title,
    ratio: requiredNumber(profile, "ratio"),
    bloomEnabled: typeof profile.bloomEnabled === "boolean" ? profile.bloomEnabled : true,
    bloomRatio: requiredNumber(profile, "bloomRatio"),
    bloomDuration: requiredNumber(profile, "bloomDuration"),
    bloomTemperature: requiredNumber(profile, "bloomTemperature"),
    ssPulsesEnabled: boolOrDerived(profile, "ssPulsesEnabled", ssPulsesNumber),
    ssPulsesNumber,
    ssPulsesInterval: requiredNumber(profile, "ssPulsesInterval"),
    ssPulseTemperatures: temperatures(profile, "ssPulseTemperatures", ssPulsesNumber),
    batchPulsesEnabled: boolOrDerived(profile, "batchPulsesEnabled", batchPulsesNumber),
    batchPulsesNumber,
    batchPulsesInterval: requiredNumber(profile, "batchPulsesInterval"),
    batchPulseTemperatures: temperatures(profile, "batchPulseTemperatures", batchPulsesNumber),
  };
}

export function applyAidenProfileChanges(
  current: AidenProfilePayload,
  changes: UpdateAidenProfileChanges,
): AidenProfilePayload {
  const next: AidenProfilePayload = { ...current, ...changes };
  if (next.ssPulseTemperatures.length !== next.ssPulsesNumber) {
    throw new ToolError("AIDEN_PROFILE_INVALID", "Liczba temperatur SS musi odpowiadać liczbie pulsów SS.", {
      ssPulsesNumber: next.ssPulsesNumber,
      ssPulseTemperatures: next.ssPulseTemperatures.length,
    });
  }
  if (next.batchPulseTemperatures.length !== next.batchPulsesNumber) {
    throw new ToolError("AIDEN_PROFILE_INVALID", "Liczba temperatur batch musi odpowiadać liczbie pulsów batch.", {
      batchPulsesNumber: next.batchPulsesNumber,
      batchPulseTemperatures: next.batchPulseTemperatures.length,
    });
  }
  return next;
}
