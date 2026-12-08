import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { coffeePrepareInputSchema } from "../src/domain.ts";
import { AGENT_WORKFLOW_VERSION, COFFEE_AGENT_WORKFLOW } from "../src/agent-workflow.ts";

const candidate = (title: string, lever: "grind" | "ratio" | "temperature", ratio: number) => ({
  title,
  variation: title,
  primaryLever: lever,
  hypothesis: "Wyższa klarowność bez utraty słodyczy.",
  tasteTarget: "słodycz i klarowność",
  predictedCup: "Lżejsze body i więcej kwiatu niż w pozostałych.",
  falsifiedIf: "Napar pusty i kwaśny.",
  rationale: "Wariant wynika z researchu i historii.",
  experiment: "Porównaj z pozostałymi propozycjami.",
  confidence: "medium" as const,
  risk: "low" as const,
  sourceIds: ["source-1"],
  waterMl: 300,
  ratio,
  grinderSetting: "6.5",
  temperatureC: 94,
  bloomEnabled: true,
  bloomRatio: 2,
  bloomDurationS: 35,
  pulseCount: 3,
  pulseIntervalS: 30,
});

const validInput = () => ({
  coffee: { name: "Ethiopia Guji", tastingNotes: ["jaśmin"], provenance: { name: "observed" } },
  research: {
    query: "Ethiopia Guji Palarnia XYZ brew guide",
    sources: [{ id: "source-1", url: "https://example.com/guji", title: "Guji", snippet: "washed floral coffee" }],
    findings: [{ claim: "Proces washed", sourceIds: ["source-1"], confidence: "high" }],
  },
  coffeeDiagnosis:
    "Gęsta washed z wysokiej uprawy, jasno palona: rozpuszcza się powoli i łatwo wychodzi kwaśno i pusto. Główne ryzyko to niedoparzenie.",
  proposalSummary: "Trzy kierunki eksperymentu.",
  proposals: [candidate("Klarowny", "ratio", 16), candidate("Słodszy", "ratio", 17), candidate("Ekstraktywny", "ratio", 15)],
  agent: { model: "raycast-agent-model" },
});

test("prepare contract accepts agent research, diagnosis and several proposals", () => {
  const input = coffeePrepareInputSchema.parse(validInput());
  assert.equal(input.research.provider, "raycast-agent");
  assert.equal(input.proposals.length, 3);
  assert.equal(input.agent.workflowVersion, AGENT_WORKFLOW_VERSION);
});

test("brew parameters have no defaults: a missing bloomDurationS is rejected", () => {
  const input = validInput();
  const { bloomDurationS: _omitted, ...withoutBloom } = input.proposals[0];
  assert.throws(() => coffeePrepareInputSchema.parse({ ...input, proposals: [withoutBloom, ...input.proposals.slice(1)] }));
});

test("prepare requires a coffee diagnosis and predicted cup", () => {
  const { coffeeDiagnosis: _diagnosis, ...withoutDiagnosis } = validInput();
  assert.throws(() => coffeePrepareInputSchema.parse(withoutDiagnosis));
  const input = validInput();
  const { predictedCup: _cup, ...withoutCup } = input.proposals[0];
  assert.throws(() => coffeePrepareInputSchema.parse({ ...input, proposals: [withoutCup, ...input.proposals.slice(1)] }));
});

test("server instructions are the same text as AGENT_INSTRUCTIONS.md", () => {
  const markdown = readFileSync(new URL("../AGENT_INSTRUCTIONS.md", import.meta.url), "utf8");
  assert.equal(COFFEE_AGENT_WORKFLOW, markdown, "Run npm run instructions:sync");
});

test("instructions close the feedback loop and keep consent before Aiden", () => {
  for (const tool of ["coffee_get_history", "coffee_prepare_recipe", "coffee_apply_recipe", "coffee_record_brew", "coffee_pending_feedback"]) {
    assert.match(COFFEE_AGENT_WORKFLOW, new RegExp(tool));
  }
  assert.match(COFFEE_AGENT_WORKFLOW, /wyraźnej zgodzie/);
});
