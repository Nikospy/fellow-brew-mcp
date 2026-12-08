import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import {
  applyRecipeInputSchema,
  backupAidenProfilesInputSchema,
  coffeeHistoryInputSchema,
  coffeePrepareInputSchema,
  coffeeRecordBrewInputSchema,
  pendingFeedbackInputSchema,
  restoreAidenProfileInputSchema,
  updateAidenProfileInputSchema,
  type CoffeePrepareInput,
  type BrewRecipe,
  type RecipeDecision,
} from "./domain";
import { asToolError, errorResult, ToolError } from "./errors";
import { registerApps } from "./apps/register";
import { FellowAidenClient, AidenApiError, type AidenClient } from "./aiden/aiden-client";
import { applyAidenProfileChanges, mapRecipeToAiden, mapRemoteProfileToAiden, sha256Hex, type AidenProfilePayload } from "./aiden/mapper";
import { normalizeRecipeCandidate } from "./recipe/engine";
import { checkProposalSet } from "./recipe/diversity";
import { nameTokens } from "./coffee-identity";
import { AGENT_WORKFLOW_VERSION, COFFEE_AGENT_WORKFLOW } from "./agent-workflow";
import { suggestDialInAdjustment } from "./recipe/feedback-adjustments";
import {
  beginOperation,
  ensureCoffee,
  failOperation,
  findCoffeeById,
  findCoffeeForCard,
  findSameCoffeeIds,
  findSimilarCoffees,
  finishOperation,
  getProposalHistory,
  listUnratedAppliedRecipes,
  getAidenProfileForRecipe,
  getAidenProfileBackup,
  listAidenProfileBackups,
  getHistory,
  getHistoryHints,
  getRecipe,
  replayOperation,
  saveAidenProfile,
  saveAidenProfileBackup,
  saveBrewRun,
  saveDraftProposals,
  saveResearchSnapshot,
  markRecipeSelected,
  updateRecipeStatus,
} from "./persistence/store";

const emptyInput = {};

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function requireDb(env: Env) {
  if (!env.DB) throw new ToolError("DATABASE_ERROR", "D1 binding DB is not configured.");
  return env.DB;
}

function createAidenClient(env: Env): AidenClient {
  if (!env.FELLOW_EMAIL || !env.FELLOW_PASSWORD) {
    throw new ToolError("AIDEN_API_ERROR", "Brak sekretów FELLOW_EMAIL/FELLOW_PASSWORD.", {}, false);
  }
  return new FellowAidenClient({ email: env.FELLOW_EMAIL, password: env.FELLOW_PASSWORD });
}

async function runTool<T>(handler: () => Promise<T>) {
  try {
    return textResult(await handler());
  } catch (error) {
    return errorResult(error);
  }
}

function replayOrContinue(begin: Awaited<ReturnType<typeof beginOperation>>) {
  if (begin.ownsOperation) return null;
  if (begin.row.status === "failed") return null;
  return replayOperation(begin.row);
}

const GENERIC_SOURCE_HOSTS = ["fellowproducts.com", "nature.com", "nih.gov", "sciencedirect.com", "wikipedia.org", "sca.coffee"];

/** Warns when the research says nothing about this particular coffee (only device guides or general science). */
function researchWarnings(input: CoffeePrepareInput) {
  const names = nameTokens(input.coffee).filter((token) => token.length >= 4);
  const specific = input.research.sources.filter((source) => {
    let host = "";
    try { host = new URL(source.url).hostname; } catch { host = ""; }
    if (GENERIC_SOURCE_HOSTS.some((generic) => host === generic || host.endsWith(`.${generic}`))) return false;
    const haystack = `${source.url} ${source.title} ${source.snippet}`.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return names.length === 0 || names.some((token) => haystack.includes(token));
  });
  if (specific.length) return [];
  return [
    "Żadne źródło researchu nie dotyczy tej konkretnej kawy (są tylko przewodniki sprzętu lub ogólna nauka). Diagnoza opiera się na etykiecie; powiedz to userowi.",
  ];
}

/** Merges per-record history of every record that is the same coffee, newest first. */
async function acrossSameCoffee<T>(db: D1Database, coffeeId: string, load: (id: string) => Promise<T[]>, dateOf: (item: T) => string, limit: number) {
  const ids = await findSameCoffeeIds(db, coffeeId);
  const items = (await Promise.all(ids.map(load))).flat();
  return items.sort((a, b) => dateOf(b).localeCompare(dateOf(a))).slice(0, limit);
}

async function resolveCoffeeId(db: D1Database, input: CoffeePrepareInput) {
  if (input.coffeeId) {
    const existing = await findCoffeeById(db, input.coffeeId);
    if (!existing) {
      throw new ToolError("COFFEE_NOT_FOUND", `Nie znaleziono kawy ${input.coffeeId}.`, { coffeeId: input.coffeeId }, true, [
        "Pomiń coffeeId albo weź go z coffee_get_history.",
      ]);
    }
    return input.coffeeId;
  }
  return (await findCoffeeForCard(db, input.coffee))?.id ?? null;
}

async function prepareRecipeTool(env: Env, rawInput: unknown) {
  const input = coffeePrepareInputSchema.parse(rawInput);
  const db = requireDb(env);
  const existingCoffeeId = await resolveCoffeeId(db, input);
  const history = existingCoffeeId ? (await Promise.all((await findSameCoffeeIds(db, existingCoffeeId)).map((id) => getHistoryHints(db, id)))).flat() : [];
  const previous = existingCoffeeId
    ? await acrossSameCoffee(db, existingCoffeeId, (id) => getProposalHistory(db, id, 50), (item) => item.createdAt, 100)
    : [];

  // Validate before touching the operation log so a rejected set can simply be resent.
  const proposals = normalizeAgentProposals(input, history);
  const diversity = checkProposalSet(proposals, previous);
  const withWarnings = proposals.map((proposal, index) => ({
    ...proposal,
    warnings: [...proposal.warnings, ...diversity.perProposal[index]],
  }));
  const setWarnings = [...diversity.setWarnings, ...researchWarnings(input)];

  const idempotencyKey = input.idempotencyKey || `prepare:${await sha256Hex(JSON.stringify(input))}`;
  const operation = await beginOperation(db, "coffee_prepare_recipe", idempotencyKey, input);
  const replay = replayOrContinue(operation);
  if (replay) return replay;

  try {
    const coffeeId = existingCoffeeId ?? await ensureCoffee(db, input.coffee);
    const researchSnapshotId = await saveResearchSnapshot(db, coffeeId, input.research, input.coffeeDiagnosis);
    const proposalGroupId = `group_${crypto.randomUUID()}`;
    const ids = await saveDraftProposals(db, coffeeId, withWarnings, {
      proposalGroupId,
      researchSnapshotId,
      model: input.agent.model ?? "raycast-agent",
      promptVersion: input.agent.workflowVersion,
    });
    const result = {
      coffeeId,
      proposalGroupId,
      recipeIds: ids.recipeIds,
      status: "draft" as const,
      summary: input.proposalSummary,
      coffeeDiagnosis: input.coffeeDiagnosis,
      setWarnings,
      model: input.agent.model ?? "raycast-agent",
      promptVersion: input.agent.workflowVersion,
      proposals: withWarnings.map((proposal, index) => ({ ...proposal, id: ids.recipeIds[index] })),
      nextStep: "Pokaż userowi propozycje (hipoteza, przewidywany smak, kluczowe parametry) i ostrzeżenia. coffee_apply_recipe dopiero po wyborze i wyraźnej zgodzie.",
    };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = asToolError(error);
    await failOperation(db, operation.operationId, "failed", normalized.code, normalized.message);
    throw error;
  }
}

function normalizeAgentProposals(input: CoffeePrepareInput, history: Awaited<ReturnType<typeof getHistoryHints>>) {
  const validSourceIds = new Set(input.research.sources.map((source) => source.id));
  return input.proposals.map((candidate) => {
    const proposal = normalizeRecipeCandidate(candidate, input.coffee, history);
    const unknownSourceIds = proposal.sourceIds.filter((sourceId) => !validSourceIds.has(sourceId));
    if (!unknownSourceIds.length) return proposal;
    return {
      ...proposal,
      sourceIds: proposal.sourceIds.filter((sourceId) => validSourceIds.has(sourceId)),
      warnings: [...proposal.warnings, `Agent podał nieznane sourceIds: ${unknownSourceIds.join(", ")}.`],
    };
  });
}

async function backupAidenProfilesTool(env: Env, rawInput: unknown) {
  const input = backupAidenProfilesInputSchema.parse(rawInput);
  const db = requireDb(env);
  const idempotencyKey = input.idempotencyKey || `backup-aiden:${await sha256Hex(JSON.stringify(input))}`;
  const operation = await beginOperation(db, "aiden_backup_profiles", idempotencyKey, input);
  const replay = replayOrContinue(operation);
  if (replay) return replay;

  try {
    const profiles = await createAidenClient(env).listProfiles();
    const saved: Array<{ backupId: string; remoteProfileId: string; title: string; payloadHash: string }> = [];
    const missing: string[] = [];
    const failed: Array<{ title: string; code: string; message: string }> = [];
    for (const title of input.titles) {
      const profile = profiles.find((candidate) => candidate.title?.trim() === title.trim());
      if (!profile || typeof profile.id !== "string" || typeof profile.title !== "string") {
        missing.push(title);
        continue;
      }
      try {
        const payload = mapRemoteProfileToAiden(profile);
        const payloadHash = await sha256Hex(JSON.stringify(payload));
        const backup = await saveAidenProfileBackup(db, profile as { id: string; title: string }, payload, payloadHash);
        if (!backup) throw new ToolError("DATABASE_ERROR", `Nie zapisano backupu profilu ${title}.`);
        saved.push({ backupId: backup.id, remoteProfileId: profile.id, title: profile.title, payloadHash });
      } catch (error) {
        const normalized = asToolError(error);
        failed.push({ title, code: normalized.code, message: normalized.message });
      }
    }
    const result = { saved, missing, failed, remoteMutation: false };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = error instanceof AidenApiError
      ? new ToolError("AIDEN_API_ERROR", error.message, { status: error.status }, true, [
          "Sprawdź aiden_get_status i ponów backup po przywróceniu połączenia.",
        ])
      : asToolError(error);
    await failOperation(db, operation.operationId, "failed", normalized.code, normalized.message);
    throw normalized;
  }
}

async function listAidenBackupsTool(env: Env) {
  return { backups: await listAidenProfileBackups(requireDb(env)) };
}

async function restoreAidenProfileTool(env: Env, rawInput: unknown) {
  const input = restoreAidenProfileInputSchema.parse(rawInput);
  const db = requireDb(env);
  const backup = await getAidenProfileBackup(db, input.backupId);
  if (!backup) {
    throw new ToolError("AIDEN_BACKUP_NOT_FOUND", `Nie znaleziono backupu ${input.backupId}.`, { backupId: input.backupId }, true, [
      "Wywołaj aiden_backup_profiles albo użyj poprawnego backupId.",
    ]);
  }
  const operation = await beginOperation(db, "aiden_restore_profile", `restore:${input.backupId}`, input);
  const replay = replayOrContinue(operation);
  if (replay) return replay;

  const payload = JSON.parse(backup.payload_json) as AidenProfilePayload;
  const client = createAidenClient(env);
  try {
    const remoteProfiles = await client.listProfiles();
    const existing = remoteProfiles.find((profile) => profile.title === backup.title);
    if (existing && typeof existing.id === "string") {
      const result = { backupId: backup.id, title: backup.title, restored: true, reconciled: true, remoteProfileId: existing.id };
      await finishOperation(db, operation.operationId, result);
      return result;
    }

    const created = await client.createProfile(payload);
    const result = { backupId: backup.id, title: backup.title, restored: true, reconciled: false, remoteProfileId: created.remoteProfileId };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = error instanceof AidenApiError
      ? new ToolError("AIDEN_API_ERROR", error.message, { status: error.status, backupId: backup.id }, true, [
          "Sprawdź aiden_list_profiles przed ponowieniem; po timeoutcie nie twórz duplikatu.",
        ])
      : asToolError(error);
    await failOperation(db, operation.operationId, "unknown", normalized.code, normalized.message);
    throw normalized;
  }
}

async function updateAidenProfileTool(env: Env, rawInput: unknown) {
  const input = updateAidenProfileInputSchema.parse(rawInput);
  const db = requireDb(env);
  const idempotencyKey = input.idempotencyKey || `update-aiden:${input.remoteProfileId}:${await sha256Hex(JSON.stringify(input.changes))}`;
  const operation = await beginOperation(db, "aiden_update_profile", idempotencyKey, input);
  const replay = replayOrContinue(operation);
  if (replay) return replay;

  let mutationStarted = false;
  try {
    const client = createAidenClient(env);
    const profile = (await client.listProfiles()).find((candidate) => candidate.id === input.remoteProfileId);
    if (!profile || typeof profile.id !== "string") {
      throw new ToolError("AIDEN_PROFILE_NOT_FOUND", `Nie znaleziono profilu Aiden ${input.remoteProfileId}.`, {
        remoteProfileId: input.remoteProfileId,
      }, true, ["Wywołaj aiden_list_profiles i użyj aktualnego remoteProfileId."]);
    }
    const current = mapRemoteProfileToAiden(profile);
    const payload = applyAidenProfileChanges(current, input.changes);
    mutationStarted = true;
    const updated = await client.updateProfile(profile.id, payload);
    const result = {
      updated: true,
      remoteMutation: true,
      remoteProfileId: updated.remoteProfileId,
      previousTitle: current.title,
      title: updated.title,
      changedFields: Object.keys(input.changes),
      backupUnchanged: true,
    };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = error instanceof AidenApiError
      ? new ToolError("AIDEN_API_ERROR", error.message, { status: error.status, remoteProfileId: input.remoteProfileId }, true, [
          "Wywołaj aiden_list_profiles przed ponowieniem; po timeoutcie sprawdź, czy zmiana już jest widoczna.",
        ])
      : asToolError(error);
    await failOperation(db, operation.operationId, mutationStarted ? "unknown" : "failed", normalized.code, normalized.message);
    throw normalized;
  }
}

function recipeFromRecord(record: Awaited<ReturnType<typeof getRecipe>>): BrewRecipe {
  if (!record) throw new ToolError("RECIPE_NOT_FOUND", "Nie znaleziono receptury.");
  const payload = JSON.parse(record.recipe_payload_json) as RecipeDecision;
  return payload.recipe;
}

const RECORD_BREW_NEXT_STEP =
  "User ustawia młynek i sam uruchamia parzenie. Po parzeniu zapytaj o smak (kwasowość, gorycz, body, klarowność, słodycz), czas i faktyczne ustawienie młynka, potem wywołaj coffee_record_brew z tym recipeId.";

async function applyRecipeTool(env: Env, rawInput: unknown) {
  const input = applyRecipeInputSchema.parse(rawInput);
  const db = requireDb(env);
  const record = await getRecipe(db, input.recipeId);
  if (!record) {
    throw new ToolError("RECIPE_NOT_FOUND", `Nie znaleziono receptury ${input.recipeId}.`, { recipeId: input.recipeId }, true, [
      "Wywołaj coffee_prepare_recipe.",
    ]);
  }
  const existing = await getAidenProfileForRecipe(db, input.recipeId);
  if (existing?.status === "succeeded") {
    return { recipeId: input.recipeId, applied: true, alreadyApplied: true, remoteProfileId: existing.remote_profile_id, title: existing.title };
  }

  const operation = await beginOperation(db, "coffee_apply_recipe", `apply:${input.recipeId}`, input);
  if (!operation.ownsOperation && operation.row.status === "succeeded") return replayOperation(operation.row);
  if (!operation.ownsOperation && operation.row.status === "pending") return replayOperation(operation.row);

  const recipe = recipeFromRecord(record);
  const mapped = await mapRecipeToAiden(recipe, record.coffee_name);
  const client = createAidenClient(env);

  try {
    const remoteProfiles = await client.listProfiles();
    const match = remoteProfiles.find((profile) => profile.title === mapped.title);
    if (match && typeof match.id === "string") {
      await saveAidenProfile(db, input.recipeId, mapped.title, mapped.payload, mapped.payloadHash, "succeeded", match.id);
      await markRecipeSelected(db, input.recipeId);
      await updateRecipeStatus(db, input.recipeId, "applied");
      const result = { recipeId: input.recipeId, applied: true, reconciled: true, remoteProfileId: match.id, title: mapped.title, nextStep: RECORD_BREW_NEXT_STEP };
      await finishOperation(db, operation.operationId, result);
      return result;
    }

    if (existing?.status === "unknown") {
      const unknown = new ToolError(
        "AIDEN_STATUS_UNKNOWN",
        "Nie znaleziono profilu po poprzedniej niepewnej operacji; nie tworzę duplikatu.",
        { recipeId: input.recipeId, title: mapped.title, payloadHash: mapped.payloadHash },
        true,
        ["Sprawdź profile Aiden ręcznie i ponów po potwierdzeniu stanu."],
      );
      await failOperation(db, operation.operationId, "unknown", unknown.code, unknown.message);
      throw unknown;
    }

    await saveAidenProfile(db, input.recipeId, mapped.title, mapped.payload, mapped.payloadHash, "pending", null);
    const created = await client.createProfile(mapped.payload);
    await saveAidenProfile(db, input.recipeId, mapped.title, mapped.payload, mapped.payloadHash, "succeeded", created.remoteProfileId);
    await markRecipeSelected(db, input.recipeId);
    await updateRecipeStatus(db, input.recipeId, "applied");
    const result = { recipeId: input.recipeId, applied: true, reconciled: false, remoteProfileId: created.remoteProfileId, title: created.title, nextStep: RECORD_BREW_NEXT_STEP };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = error instanceof AidenApiError
      ? new ToolError("AIDEN_API_ERROR", error.message, { status: error.status, recipeId: input.recipeId }, true, [
          "Wywołaj ponownie; jeśli timeout wystąpił po wysłaniu, najpierw użyj aiden_list_profiles.",
        ])
      : asToolError(error);
    if (normalized.code === "AIDEN_API_ERROR") {
      await saveAidenProfile(db, input.recipeId, mapped.title, mapped.payload, mapped.payloadHash, "unknown", null);
      await failOperation(db, operation.operationId, "unknown", normalized.code, normalized.message);
    } else if (normalized.code !== "AIDEN_STATUS_UNKNOWN") {
      await failOperation(db, operation.operationId, "failed", normalized.code, normalized.message);
    }
    throw normalized;
  }
}

async function historyTool(env: Env, rawInput: unknown) {
  const input = coffeeHistoryInputSchema.parse(rawInput);
  const db = requireDb(env);
  let coffeeId: string | null = null;
  let matchedBy: "coffeeId" | "identity" | "none" = "none";
  if (input.coffeeId) {
    const coffee = await findCoffeeById(db, input.coffeeId);
    if (!coffee) throw new ToolError("COFFEE_NOT_FOUND", `Nie znaleziono kawy ${input.coffeeId}.`, { coffeeId: input.coffeeId }, true, [
      "Wywołaj coffee_get_history z polem coffee (CoffeeCard).",
    ]);
    coffeeId = input.coffeeId;
    matchedBy = "coffeeId";
  } else if (input.coffee) {
    const match = await findCoffeeForCard(db, input.coffee);
    if (match) {
      coffeeId = match.id;
      matchedBy = "identity";
    }
  }
  const similarCoffees = input.coffee ? await findSimilarCoffees(db, input.coffee, coffeeId ?? undefined) : [];
  if (!coffeeId) {
    return {
      coffeeId: null,
      matchedBy,
      similarCoffees,
      proposals: [],
      runs: [],
      unratedApplied: [],
      nextStep: similarCoffees.length
        ? "Nowa kawa albo zapisana pod inną nazwą: zapytaj usera, czy to któraś z similarCoffees. Jeśli tak, wywołaj coffee_get_history z jej coffeeId i przekaż go do coffee_prepare_recipe."
        : "Brak historii tej kawy. Zrób research i diagnozę od zera.",
    };
  }
  const id = coffeeId;
  const [runs, proposals, unratedApplied] = await Promise.all([
    acrossSameCoffee(db, id, (one) => getHistory(db, one, input.limit, input.includeFeedback), (run) => String((run as Record<string, unknown>).createdAt ?? ""), input.limit),
    acrossSameCoffee(db, id, (one) => getProposalHistory(db, one, 20), (item) => item.createdAt, 20),
    acrossSameCoffee(db, id, (one) => listUnratedAppliedRecipes(db, one), (item) => item.appliedAt, 5),
  ]);
  return {
    coffeeId,
    matchedBy,
    similarCoffees,
    proposals: proposals.map(({ recipe: _recipe, ...rest }) => rest),
    runs,
    unratedApplied,
    nextStep: unratedApplied.length
      ? "Są receptury wysłane do Aiden bez zapisanego parzenia. Najpierw zapytaj usera o smak ostatniego parzenia i zapisz go przez coffee_record_brew."
      : runs.length
        ? "Kawa ma ocenione parzenia: następny zestaw to dial-in od najlepiej ocenionej receptury, w kierunku wskazanym przez feedback. Nie powtarzaj receptur z proposals."
        : "Kawa ma propozycje, ale żadnej ocenionej: nie powtarzaj ich, zaproponuj inne hipotezy albo zapytaj, czy któraś była parzona.",
  };
}

async function pendingFeedbackTool(env: Env, rawInput: unknown) {
  const input = pendingFeedbackInputSchema.parse(rawInput ?? {});
  const recipes = await listUnratedAppliedRecipes(requireDb(env), undefined, input.limit);
  return {
    recipes,
    nextStep: recipes.length
      ? "Zapytaj usera, czy parzył te receptury i jak smakowały; zapisz każde parzenie przez coffee_record_brew."
      : "Brak receptur czekających na ocenę.",
  };
}

async function recordBrewTool(env: Env, rawInput: unknown) {
  const input = coffeeRecordBrewInputSchema.parse(rawInput);
  const db = requireDb(env);
  const recipe = await getRecipe(db, input.recipeId);
  if (!recipe) throw new ToolError("RECIPE_NOT_FOUND", `Nie znaleziono receptury ${input.recipeId}.`, { recipeId: input.recipeId }, true, [
    "Wywołaj coffee_get_history lub przygotuj recepturę ponownie.",
  ]);

  const idempotencyKey = input.idempotencyKey || `brew:${await sha256Hex(JSON.stringify(input))}`;
  const operation = await beginOperation(db, "coffee_record_brew", idempotencyKey, input);
  const replay = replayOrContinue(operation);
  if (replay) return replay;

  try {
    const suggested = input.feedback
      ? suggestDialInAdjustment(input.feedback, input.actualGrinderSetting)
      : null;
    const adjustment = suggested
      ? {
          previousSetting: suggested.fromSetting,
          nextSetting: suggested.toSetting,
          direction: suggested.direction,
          reason: suggested.reason,
          confidence: suggested.confidence,
        }
      : null;
    const brewRunId = await saveBrewRun(db, { ...input, adjustment });
    const result = { brewRunId, saved: true, suggestedAdjustment: suggested };
    await finishOperation(db, operation.operationId, result);
    return result;
  } catch (error) {
    const normalized = asToolError(error);
    await failOperation(db, operation.operationId, "failed", normalized.code, normalized.message);
    throw error;
  }
}

function authorized(request: Request, env: Env) {
  return Boolean(env.MCP_AUTH_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MCP_AUTH_TOKEN}`;
}

function createServer(env: Env) {
  const server = new McpServer({ name: "Fellow Brew MCP", version: "0.4.0" }, { instructions: COFFEE_AGENT_WORKFLOW });

  server.registerPrompt(
    "coffee_recipe_workflow",
    {
      title: "Coffee recipe workflow",
      description: "Pełna instrukcja agenta Coffee Brew (ta sama co AGENT_INSTRUCTIONS.md): diagnoza kawy, zestaw wyczuwalnie różnych eksperymentów, zgoda przed Aiden, zapis feedbacku.",
      argsSchema: {},
    },
    async () => ({ messages: [{ role: "user", content: { type: "text", text: COFFEE_AGENT_WORKFLOW } }] }),
  );

  server.registerTool(
    "coffee_prepare_recipe",
    { description: `Persist 2-5 recipe experiments authored by the agent. Before calling: coffee_get_history with the CoffeeCard, research about this specific coffee, then coffeeDiagnosis. Every proposal sets all brew parameters explicitly (no defaults), names its primaryLever, predictedCup and falsifiedIf. Rejects the set with PROPOSAL_SET_TOO_SIMILAR when two proposals would taste the same (grind <0.5, ratio <1, temperature <3°C, pulses, bloom); then change the set, not the thresholds. Warns when a proposal repeats an earlier recipe for this coffee. Workflow: ${AGENT_WORKFLOW_VERSION}.`, inputSchema: coffeePrepareInputSchema.shape },
    async (input) => runTool(() => prepareRecipeTool(env, input)),
  );
  server.registerTool(
    "coffee_apply_recipe",
    { description: "Apply a persisted draft recipe to Fellow Aiden after explicit user confirmation. Does not start brewing. Afterwards ask about the taste and call coffee_record_brew.", inputSchema: applyRecipeInputSchema.shape },
    async (input) => runTool(() => applyRecipeTool(env, input)),
  );
  server.registerTool(
    "coffee_get_history",
    { description: "Call first, right after reading the label. Pass coffee (the CoffeeCard) or coffeeId. Returns earlier proposals with full parameters, recorded brews with feedback, recipes applied but not yet rated, and similarCoffees when the same coffee may be stored under another name.", inputSchema: coffeeHistoryInputSchema.shape },
    async (input) => runTool(() => historyTool(env, input)),
  );
  server.registerTool(
    "coffee_record_brew",
    { description: "Persist an actual brew and structured taste feedback without changing historical recipes. Returns a grinder suggestion plus alternative levers for the same symptom. Without this call the next proposal set has nothing to learn from.", inputSchema: coffeeRecordBrewInputSchema.shape },
    async (input) => runTool(() => recordBrewTool(env, input)),
  );
  server.registerTool(
    "coffee_pending_feedback",
    { description: "List recipes applied to Aiden that have no recorded brew yet. Call at the start of a conversation and ask the user how those brews tasted.", inputSchema: pendingFeedbackInputSchema.shape },
    async (input) => runTool(() => pendingFeedbackTool(env, input)),
  );
  server.registerTool(
    "aiden_list_profiles",
    { description: "List Aiden profiles for duplicate detection and timeout reconciliation.", inputSchema: emptyInput },
    async () => runTool(async () => ({ profiles: await createAidenClient(env).listProfiles() })),
  );
  server.registerTool(
    "aiden_backup_profiles",
    { description: "Save selected existing Aiden profiles locally by exact title before the user removes them from Aiden. Read-only against the device; no profile is deleted or changed.", inputSchema: backupAidenProfilesInputSchema.shape },
    async (input) => runTool(() => backupAidenProfilesTool(env, input)),
  );
  server.registerTool(
    "aiden_list_backups",
    { description: "List locally saved Aiden profile backups from D1. This does not contact or change the device.", inputSchema: emptyInput },
    async () => runTool(() => listAidenBackupsTool(env)),
  );
  server.registerTool(
    "aiden_restore_profile",
    { description: "Restore a locally backed-up Aiden profile after explicit user confirmation; first reconciles by title to avoid duplicates.", inputSchema: restoreAidenProfileInputSchema.shape },
    async (input) => runTool(() => restoreAidenProfileTool(env, input)),
  );
  server.registerTool(
    "aiden_update_profile",
    { description: "Edit an existing Aiden profile after explicit user confirmation. Accepts only known profile fields, reads the current profile first, preserves all unspecified fields, and never creates a duplicate.", inputSchema: updateAidenProfileInputSchema.shape },
    async (input) => runTool(() => updateAidenProfileTool(env, input)),
  );
  server.registerTool(
    "aiden_get_status",
    { description: "Check Fellow Aiden API connectivity without changing device state.", inputSchema: emptyInput },
    async () => runTool(async () => createAidenClient(env).healthCheck()),
  );

  // MCP Apps: interactive views rendered in the chat (brew card, coffee history, pending feedback).
  registerApps(server, env);
  return server;
}

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/mcp") return Response.json({ service: "fellow-brew-mcp", mcp: "/mcp" });
    if (!authorized(request, env)) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
      });
    }
    return createMcpHandler(() => createServer(env))(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
