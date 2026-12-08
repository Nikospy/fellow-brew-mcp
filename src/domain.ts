import { z } from "zod";
import { AGENT_WORKFLOW_VERSION } from "./agent-workflow.ts";

export const provenanceValueSchema = z.enum(["observed", "inferred", "unknown"]);

export const researchSourceSchema = z
  .object({
    id: z.string().min(1).max(120),
    url: z.string().url().max(2000),
    title: z.string().min(1).max(300),
    snippet: z.string().max(2000),
    publishedAt: z.string().max(120).optional(),
  })
  .strict();

export const researchFindingSchema = z
  .object({
    claim: z.string().min(1).max(1000),
    sourceIds: z.array(z.string().min(1).max(120)).max(10),
    confidence: z.enum(["low", "medium", "high"]),
  })
  .strict();

export const agentResearchSchema = z
  .object({
    provider: z.string().min(1).max(80).default("raycast-agent"),
    query: z.string().min(1).max(1000),
    summary: z.string().max(3000).optional(),
    sources: z.array(researchSourceSchema).max(20),
    findings: z.array(researchFindingSchema).max(50).default([]),
  })
  .strict();

export const agentMetadataSchema = z
  .object({
    model: z.string().max(200).optional(),
    workflowVersion: z.string().max(100).default(AGENT_WORKFLOW_VERSION),
  })
  .strict();

export const coffeeCardSchema = z
  .object({
    name: z.string().min(1).max(200),
    roaster: z.string().max(200).nullable().optional(),
    origin: z.string().max(200).nullable().optional(),
    region: z.string().max(200).nullable().optional(),
    producer: z.string().max(200).nullable().optional(),
    variety: z.string().max(200).nullable().optional(),
    process: z.string().max(100).nullable().optional(),
    roastLevel: z.enum(["light", "medium", "dark"]).nullable().optional(),
    roastDate: z.string().date().nullable().optional(),
    tastingNotes: z.array(z.string().min(1).max(100)).max(20).default([]),
    labelRawText: z.string().max(10000).nullable().optional(),
    provenance: z.record(z.string(), provenanceValueSchema).default({}),
  })
  .strict();

export const brewLeverSchema = z.enum(["baseline", "grind", "ratio", "temperature", "agitation", "bloom"]);

export const recipeProposalCandidateSchema = z
  .object({
    title: z.string().min(1).max(120),
    variation: z.string().min(1).max(80),
    primaryLever: brewLeverSchema.describe(
      "The one lever this proposal tests against the others: grind, ratio, temperature, agitation (pulse count/interval), bloom, or baseline (at most one: your best single guess).",
    ),
    hypothesis: z.string().min(1).max(500),
    tasteTarget: z.string().min(1).max(300),
    predictedCup: z.string().min(10).max(400).describe("What the cup will taste like compared with the other proposals."),
    falsifiedIf: z.string().min(10).max(400).describe("Which taste result would show this hypothesis was wrong."),
    rationale: z.string().min(1).max(1000),
    experiment: z.string().min(1).max(500),
    confidence: z.enum(["low", "medium", "high"]),
    risk: z.enum(["low", "medium", "high"]),
    sourceIds: z.array(z.string().min(1).max(120)).max(10).default([]),
    waterMl: z.number().int().min(150).max(1500),
    ratio: z.number().min(14).max(20),
    grinderSetting: z.string().min(1).max(120).describe("Opus 2 setting; may include a short label, with the numeric setting at the end."),
    temperatureC: z.number().min(80).max(99).describe("Bloom temperature."),
    pulseTemperaturesC: z.array(z.number().min(80).max(99)).min(1).max(8).optional().describe("One temperature per pulse; omit only for a constant profile."),
    bloomEnabled: z.boolean(),
    bloomRatio: z.number().min(1).max(4),
    bloomDurationS: z.number().int().min(0).max(120),
    pulseCount: z.number().int().min(1).max(8),
    pulseIntervalS: z.number().int().min(0).max(180),
  })
  .strict()
  .superRefine((candidate, context) => {
    if (candidate.pulseTemperaturesC && candidate.pulseTemperaturesC.length !== candidate.pulseCount) {
      context.addIssue({
        code: "custom",
        path: ["pulseTemperaturesC"],
        message: "Liczba temperatur pulsów musi odpowiadać pulseCount.",
      });
    }
  });

export const coffeePrepareInputSchema = z
  .object({
    coffee: coffeeCardSchema,
    coffeeId: z.string().min(1).max(120).optional().describe("Existing coffeeId from coffee_get_history when the user confirmed it is the same coffee."),
    waterMl: z.number().int().min(150).max(1500).default(300),
    tasteGoal: z.string().max(200).optional(),
    preferences: z
      .object({
        profile: z.string().max(500).optional(),
        avoid: z.array(z.string().min(1).max(120)).max(20).default([]),
        exploration: z.enum(["conservative", "balanced", "experimental"]).default("experimental"),
      })
      .default({ exploration: "experimental", avoid: [] }),
    research: agentResearchSchema,
    coffeeDiagnosis: z
      .string()
      .min(80)
      .max(1500)
      .describe("3-6 sentences, no parameters: how this coffee will extract and why, and the main risk in the cup."),
    proposalSummary: z.string().min(1).max(2000),
    proposals: z.array(recipeProposalCandidateSchema).min(2).max(5),
    agent: agentMetadataSchema.default({ workflowVersion: AGENT_WORKFLOW_VERSION }),
    idempotencyKey: z.string().min(1).max(120).optional(),
  })
  .strict();

export const recipeProposalSetSchema = z
  .object({
    summary: z.string().min(1).max(1000),
    proposals: z.array(recipeProposalCandidateSchema).min(2).max(5),
  })
  .strict();

export const feedbackSchema = z
  .object({
    rawText: z.string().min(1).max(5000),
    acidity: z.enum(["low", "medium", "high"]).optional(),
    body: z.enum(["light", "medium", "heavy"]).optional(),
    bitterness: z.enum(["none", "low", "medium", "high"]).optional(),
    clarity: z.enum(["low", "medium", "high"]).optional(),
  })
  .strict();

export const coffeeRecordBrewInputSchema = z
  .object({
    recipeId: z.string().min(1).max(120),
    actualWaterMl: z.number().int().min(1).max(1500),
    actualDoseG: z.number().positive().max(200),
    actualGrinderSetting: z.string().min(1).max(30),
    brewTimeS: z.number().int().min(1).max(7200),
    rating: z.number().int().min(1).max(5).optional(),
    feedback: feedbackSchema.optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
  })
  .strict();

export const coffeeLookupSchema = z
  .object({
    name: z.string().min(1).max(200),
    roaster: z.string().max(200).nullable().optional(),
    origin: z.string().max(200).nullable().optional(),
    process: z.string().max(100).nullable().optional(),
  })
  .passthrough();

export const coffeeHistoryInputSchema = z
  .object({
    coffeeId: z.string().min(1).max(120).optional(),
    coffee: coffeeLookupSchema.optional().describe("CoffeeCard read from the label; use it when coffeeId is not known yet."),
    limit: z.number().int().min(1).max(50).default(10),
    includeFeedback: z.boolean().default(true),
  })
  .strict()
  .refine((input) => Boolean(input.coffeeId || input.coffee), "Podaj coffeeId albo coffee (CoffeeCard).");

export const pendingFeedbackInputSchema = z
  .object({ limit: z.number().int().min(1).max(20).default(5) })
  .strict();

export const applyRecipeInputSchema = z
  .object({ recipeId: z.string().min(1).max(120) })
  .strict();

export const backupAidenProfilesInputSchema = z
  .object({
    titles: z.array(z.string().min(1).max(200)).min(1).max(20),
    idempotencyKey: z.string().min(1).max(120).optional(),
  })
  .strict();

export const restoreAidenProfileInputSchema = z
  .object({ backupId: z.string().min(1).max(120) })
  .strict();

const aidenProfileChangesSchema = z
  .object({
    title: z.string().min(1).max(50).regex(/^[A-Za-z0-9 !@#$%&*\-+?/.,:)(]+$/),
    ratio: z.number().min(14).max(20).refine((value) => Number.isInteger(value * 2)),
    bloomEnabled: z.boolean(),
    bloomRatio: z.number().min(1).max(4).refine((value) => Number.isInteger(value * 2)),
    bloomDuration: z.number().int().min(0).max(120),
    bloomTemperature: z.number().min(80).max(99),
    ssPulsesEnabled: z.boolean(),
    ssPulsesNumber: z.number().int().min(0).max(8),
    ssPulsesInterval: z.number().int().min(0).max(180),
    ssPulseTemperatures: z.array(z.number().min(80).max(99)).max(8),
    batchPulsesEnabled: z.boolean(),
    batchPulsesNumber: z.number().int().min(0).max(8),
    batchPulsesInterval: z.number().int().min(0).max(180),
    batchPulseTemperatures: z.array(z.number().min(80).max(99)).max(8),
  })
  .partial()
  .strict()
  .refine((changes) => Object.keys(changes).length > 0, "Podaj przynajmniej jedno pole do zmiany.");

export const updateAidenProfileInputSchema = z
  .object({
    remoteProfileId: z.string().min(1).max(120),
    changes: aidenProfileChangesSchema,
    idempotencyKey: z.string().min(1).max(120).optional(),
  })
  .strict();

export type CoffeeCard = z.infer<typeof coffeeCardSchema>;
export type Feedback = z.infer<typeof feedbackSchema>;
export type CoffeePrepareInput = z.infer<typeof coffeePrepareInputSchema>;
export type CoffeeRecordBrewInput = z.infer<typeof coffeeRecordBrewInputSchema>;
export type BrewLever = z.infer<typeof brewLeverSchema>;
export type CoffeeLookup = z.infer<typeof coffeeLookupSchema>;
export type RecipeProposalCandidate = z.infer<typeof recipeProposalCandidateSchema>;
export type RecipeProposalSet = z.infer<typeof recipeProposalSetSchema>;
export type ResearchSnapshot = z.infer<typeof agentResearchSchema>;
export type BackupAidenProfilesInput = z.infer<typeof backupAidenProfilesInputSchema>;
export type RestoreAidenProfileInput = z.infer<typeof restoreAidenProfileInputSchema>;
export type UpdateAidenProfileInput = z.infer<typeof updateAidenProfileInputSchema>;
export type UpdateAidenProfileChanges = z.infer<typeof aidenProfileChangesSchema>;

export type RecipeStatus = "draft" | "applied" | "archived";
export type BrewRunStatus = "planned" | "started" | "completed" | "rated" | "abandoned";
export type OperationStatus = "pending" | "succeeded" | "failed" | "unknown";

export type BrewRecipe = {
  waterMl: number;
  doseG: number;
  ratio: number;
  grinder: {
    model: "Fellow Opus 2";
    setting: string;
    type: "initial" | "adjusted";
    confidence: "starting_point" | "low" | "medium" | "high";
  };
  aiden: {
    temperatureC: number;
    bloomEnabled: boolean;
    bloomRatio: number;
    bloomDurationS: number;
    pulseCount: number;
    pulseIntervalS: number;
    pulseTemperaturesC?: number[];
  };
};

export type RecipeDecision = {
  recipe: BrewRecipe;
  warnings: string[];
  assumptions: string[];
  confidence: "low" | "medium" | "high";
};

export type RecipeProposal = RecipeDecision & {
  id?: string;
  title: string;
  variation: string;
  primaryLever: BrewLever;
  hypothesis: string;
  predictedCup: string;
  falsifiedIf: string;
  tasteTarget: string;
  rationale: string;
  experiment: string;
  risk: "low" | "medium" | "high";
  sourceIds: string[];
};

export type HistoryHint = {
  grinderSetting: string | null;
  rating: number | null;
  feedbackRawText: string | null;
  suggestedNextSetting: string | null;
};
