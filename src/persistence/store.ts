import type {
  BrewRecipe,
  CoffeeCard,
  Feedback,
  HistoryHint,
  OperationStatus,
  RecipeDecision,
  RecipeProposal,
  ResearchSnapshot,
} from "../domain";
import { ToolError } from "../errors";
import { isSameCoffee, similarity, type CoffeeIdentityInput } from "../coffee-identity";

export type OperationRow = {
  operation_id: string;
  status: OperationStatus;
  output_json_redacted: string | null;
  error_code: string | null;
  error_message: string | null;
};

export type RecipeRecord = {
  id: string;
  coffee_id: string;
  coffee_name: string;
  status: "draft" | "applied" | "archived";
  water_ml: number;
  dose_g: number;
  ratio: number;
  grinder_model: string;
  grinder_setting: string;
  temperature_c: number;
  bloom_enabled: number;
  bloom_ratio: number;
  bloom_duration_s: number;
  pulse_count: number;
  pulses_json: string;
  recipe_payload_json: string;
  proposal_group_id: string | null;
  proposal_title: string | null;
  variation: string | null;
  hypothesis: string | null;
  taste_target: string | null;
  rationale: string | null;
  experiment: string | null;
  confidence: "low" | "medium" | "high" | null;
  risk: "low" | "medium" | "high" | null;
  source_ids_json: string;
  research_snapshot_id: string | null;
  llm_model: string | null;
  prompt_version: string | null;
  selected: number;
  created_at: string;
};

export type AidenProfileRecord = {
  id: string;
  recipe_id: string;
  remote_profile_id: string | null;
  title: string;
  payload_json: string;
  payload_hash: string;
  status: "pending" | "succeeded" | "failed" | "unknown";
};

export type AidenProfileBackupRecord = {
  id: string;
  remote_profile_id: string;
  title: string;
  payload_json: string;
  raw_profile_json: string;
  payload_hash: string;
};

export type AidenProfileBackupSummary = {
  id: string;
  remote_profile_id: string;
  title: string;
  payload_hash: string;
  created_at: string;
  updated_at: string;
};

function id(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function json(value: unknown) {
  return JSON.stringify(value);
}

export async function beginOperation(
  db: D1Database,
  toolName: string,
  idempotencyKey: string,
  input: unknown,
) {
  const operationId = id("op");
  const inputJson = json(input);
  await db
    .prepare(
      `INSERT OR IGNORE INTO operation_log
       (id, operation_id, operation, tool_name, idempotency_key, status,
        input_json_redacted, request_json)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .bind(operationId, operationId, toolName, toolName, idempotencyKey, inputJson, inputJson)
    .run();

  const row = await db
    .prepare(
      `SELECT operation_id, status, output_json_redacted, error_code, error_message
       FROM operation_log WHERE idempotency_key = ?`,
    )
    .bind(idempotencyKey)
    .first<OperationRow>();

  if (!row) throw new ToolError("DATABASE_ERROR", "Nie udało się utworzyć dziennika operacji.");
  return { operationId, ownsOperation: row.operation_id === operationId, row };
}

export async function finishOperation(db: D1Database, operationId: string, output: unknown) {
  const outputJson = json(output);
  await db
    .prepare(
      `UPDATE operation_log
       SET status = 'succeeded', output_json_redacted = ?, response_json = ?,
           finished_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE operation_id = ?`,
    )
    .bind(outputJson, outputJson, operationId)
    .run();
}

export async function failOperation(
  db: D1Database,
  operationId: string,
  status: "failed" | "unknown",
  code: string,
  message: string,
) {
  await db
    .prepare(
      `UPDATE operation_log
       SET status = ?, error_code = ?, error_message = ?, error = ?,
           finished_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE operation_id = ?`,
    )
    .bind(status, code, message.slice(0, 1000), message.slice(0, 1000), operationId)
    .run();
}

export function replayOperation(row: OperationRow) {
  if (row.status === "succeeded" && row.output_json_redacted) {
    return JSON.parse(row.output_json_redacted) as unknown;
  }
  if (row.status === "pending") {
    throw new ToolError(
      "OPERATION_IN_PROGRESS",
      "Ta operacja jest już wykonywana.",
      { operationId: row.operation_id },
      true,
      ["Sprawdź ponownie po chwili; nie wysyłaj drugiego żądania z tym samym kluczem."],
    );
  }
  throw new ToolError(
    "OPERATION_UNKNOWN",
    "Wynik poprzedniej operacji jest nieznany.",
    { operationId: row.operation_id, status: row.status },
    true,
    ["Użyj narzędzia diagnostycznego lub listy profili Aiden do rekoncyliacji."],
  );
}

export async function findCoffeeById(db: D1Database, coffeeId: string) {
  return db.prepare("SELECT id, name, roaster, origin, process FROM coffees WHERE id = ?").bind(coffeeId).first<{ id: string; name: string; roaster: string | null; origin: string | null; process: string | null }>();
}

type CoffeeRow = { id: string; name: string; roaster: string | null; origin: string | null; process: string | null; created_at: string };

async function listCoffeeRows(db: D1Database) {
  const result = await db
    .prepare("SELECT id, name, roaster, origin, process, created_at FROM coffees ORDER BY created_at DESC LIMIT 1000")
    .all<CoffeeRow>();
  return result.results ?? [];
}

/** Same coffee by normalized identity (name without roaster, process and filler words; roaster compatible). */
export async function findCoffeeForCard(db: D1Database, coffee: CoffeeIdentityInput) {
  const exact = await db
    .prepare(
      `SELECT id, name FROM coffees
       WHERE name = ? AND COALESCE(roaster, '') = COALESCE(?, '')
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(coffee.name, coffee.roaster ?? null)
    .first<{ id: string; name: string }>();
  if (exact) return exact;
  const match = (await listCoffeeRows(db)).find((row) => isSameCoffee(row, coffee));
  return match ? { id: match.id, name: match.name } : null;
}

/** All coffee records that are the same coffee as the given one (older duplicates included). */
export async function findSameCoffeeIds(db: D1Database, coffeeId: string) {
  const rows = await listCoffeeRows(db);
  const primary = rows.find((row) => row.id === coffeeId);
  if (!primary) return [coffeeId];
  return [primary.id, ...rows.filter((row) => row.id !== primary.id && isSameCoffee(row, primary)).map((row) => row.id)];
}

/** Coffees that may be the same one written differently; the agent asks the user before linking. */
export async function findSimilarCoffees(db: D1Database, coffee: CoffeeIdentityInput, excludeId?: string, limit = 5) {
  return (await listCoffeeRows(db))
    .filter((row) => row.id !== excludeId)
    .map((row) => ({ coffeeId: row.id, name: row.name, roaster: row.roaster, origin: row.origin, process: row.process, similarity: Math.round(similarity(row, coffee) * 100) / 100 }))
    .filter((row) => row.similarity >= 0.5)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

export async function ensureCoffee(db: D1Database, coffee: CoffeeCard) {
  const existing = await findCoffeeForCard(db, coffee);
  if (existing) return existing.id;
  const coffeeId = id("coffee");
  await db
    .prepare(
      `INSERT INTO coffees
       (id, name, roaster, origin, region, producer, variety, process, roast_level,
        roast_date, tasting_notes_json, label_raw_text, provenance_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      coffeeId,
      coffee.name,
      coffee.roaster ?? null,
      coffee.origin ?? null,
      coffee.region ?? null,
      coffee.producer ?? null,
      coffee.variety ?? null,
      coffee.process ?? null,
      coffee.roastLevel ?? null,
      coffee.roastDate ?? null,
      json(coffee.tastingNotes),
      coffee.labelRawText ?? null,
      json(coffee.provenance),
    )
    .run();
  return coffeeId;
}

export async function saveDraftRecipe(
  db: D1Database,
  coffee: CoffeeCard,
  decision: RecipeDecision,
  source: string,
) {
  const existingCoffee = await findCoffeeForCard(db, coffee);
  const coffeeId = existingCoffee?.id ?? id("coffee");
  const recipeId = id("recipe");
  const recipePayload = { ...decision, source };
  const statements: D1PreparedStatement[] = [];

  if (!existingCoffee) {
    statements.push(
      db
        .prepare(
          `INSERT INTO coffees
           (id, name, roaster, origin, region, producer, variety, process, roast_level,
            roast_date, tasting_notes_json, label_raw_text, provenance_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          coffeeId,
          coffee.name,
          coffee.roaster ?? null,
          coffee.origin ?? null,
          coffee.region ?? null,
          coffee.producer ?? null,
          coffee.variety ?? null,
          coffee.process ?? null,
          coffee.roastLevel ?? null,
          coffee.roastDate ?? null,
          json(coffee.tastingNotes),
          coffee.labelRawText ?? null,
          json(coffee.provenance),
        ),
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO brew_recipes
         (id, coffee_id, status, water_ml, dose_g, ratio, grinder_model, grinder_setting,
          temperature_c, bloom_enabled, bloom_ratio, bloom_duration_s, pulse_count,
          pulses_json, recipe_payload_json, source)
         VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        recipeId,
        coffeeId,
        decision.recipe.waterMl,
        decision.recipe.doseG,
        decision.recipe.ratio,
        decision.recipe.grinder.model,
        decision.recipe.grinder.setting,
        decision.recipe.aiden.temperatureC,
        decision.recipe.aiden.bloomEnabled ? 1 : 0,
        decision.recipe.aiden.bloomRatio,
        decision.recipe.aiden.bloomDurationS,
        decision.recipe.aiden.pulseCount,
        json({ pulseIntervalS: decision.recipe.aiden.pulseIntervalS }),
        json(recipePayload),
        source,
      ),
  );

  await db.batch(statements);
  return { coffeeId, recipeId };
}

export async function saveResearchSnapshot(db: D1Database, coffeeId: string, snapshot: ResearchSnapshot, coffeeDiagnosis?: string) {
  const snapshotId = id("research");
  const statements: D1PreparedStatement[] = [
    db.prepare(
      `INSERT INTO research_snapshots (id, coffee_id, query, provider, sources_json, research_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(snapshotId, coffeeId, snapshot.query, snapshot.provider, json(snapshot.sources), json({ ...snapshot, coffeeDiagnosis })),
  ];
  for (const source of snapshot.sources) {
    statements.push(
      db.prepare(
        `INSERT INTO research_sources (id, snapshot_id, url, title, snippet, published_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(id("source"), snapshotId, source.url, source.title, source.snippet, source.publishedAt ?? null),
    );
  }
  await db.batch(statements);
  return snapshotId;
}

export async function saveDraftProposals(
  db: D1Database,
  coffeeId: string,
  proposals: RecipeProposal[],
  metadata: { proposalGroupId: string; researchSnapshotId: string; model: string; promptVersion: string },
) {
  const statements: D1PreparedStatement[] = [];
  const recipeIds: string[] = [];
  for (const proposal of proposals) {
    const recipeId = id("recipe");
    recipeIds.push(recipeId);
    statements.push(
      db.prepare(
        `INSERT INTO brew_recipes
         (id, coffee_id, status, water_ml, dose_g, ratio, grinder_model, grinder_setting,
          temperature_c, bloom_enabled, bloom_ratio, bloom_duration_s, pulse_count,
          pulses_json, recipe_payload_json, source, proposal_group_id, proposal_title,
          variation, hypothesis, taste_target, rationale, experiment, confidence, risk,
          source_ids_json, research_snapshot_id, llm_model, prompt_version)
         VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'llm_research', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        recipeId,
        coffeeId,
        proposal.recipe.waterMl,
        proposal.recipe.doseG,
        proposal.recipe.ratio,
        proposal.recipe.grinder.model,
        proposal.recipe.grinder.setting,
        proposal.recipe.aiden.temperatureC,
        proposal.recipe.aiden.bloomEnabled ? 1 : 0,
        proposal.recipe.aiden.bloomRatio,
        proposal.recipe.aiden.bloomDurationS,
        proposal.recipe.aiden.pulseCount,
        json({ pulseIntervalS: proposal.recipe.aiden.pulseIntervalS }),
        json(proposal),
        metadata.proposalGroupId,
        proposal.title,
        proposal.variation,
        proposal.hypothesis,
        proposal.tasteTarget,
        proposal.rationale,
        proposal.experiment,
        proposal.confidence,
        proposal.risk,
        json(proposal.sourceIds),
        metadata.researchSnapshotId,
        metadata.model,
        metadata.promptVersion,
      ),
    );
  }
  await db.batch(statements);
  return { coffeeId, recipeIds };
}

export async function getRecipe(db: D1Database, recipeId: string) {
  return db
    .prepare(
      `SELECT r.id, r.coffee_id, c.name AS coffee_name, r.status, r.water_ml, r.dose_g,
              r.ratio, r.grinder_model, r.grinder_setting, r.temperature_c,
              r.bloom_enabled, r.bloom_ratio, r.bloom_duration_s, r.pulse_count,
              r.pulses_json, r.recipe_payload_json, r.proposal_group_id,
              r.proposal_title, r.variation, r.hypothesis, r.taste_target,
              r.rationale, r.experiment, r.confidence, r.risk, r.source_ids_json,
              r.research_snapshot_id, r.llm_model, r.prompt_version, r.selected, r.created_at,
       FROM brew_recipes r JOIN coffees c ON c.id = r.coffee_id
       WHERE r.id = ?`,
    )
    .bind(recipeId)
    .first<RecipeRecord>();
}

export async function markRecipeSelected(db: D1Database, recipeId: string) {
  const record = await getRecipe(db, recipeId);
  if (!record) throw new ToolError("RECIPE_NOT_FOUND", `Nie znaleziono receptury ${recipeId}.`);
  if (!record.proposal_group_id) return;
  await db.batch([
    db.prepare("UPDATE brew_recipes SET selected = 0 WHERE proposal_group_id = ?").bind(record.proposal_group_id),
    db.prepare("UPDATE brew_recipes SET selected = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(recipeId),
  ]);
}

export async function getHistoryHints(db: D1Database, coffeeId: string, limit = 10): Promise<HistoryHint[]> {
  const result = await db
    .prepare(
      `SELECT br.actual_grinder_setting AS grinderSetting,
              br.rating AS rating,
              br.feedback_raw_text AS feedbackRawText,
              da.next_setting AS suggestedNextSetting
       FROM brew_runs br
       JOIN brew_recipes r ON r.id = br.recipe_id
       LEFT JOIN dial_in_adjustments da ON da.brew_run_id = br.id
       WHERE r.coffee_id = ?
       ORDER BY br.created_at DESC LIMIT ?`,
    )
    .bind(coffeeId, limit)
    .all<HistoryHint>();
  return result.results ?? [];
}

export async function getHistory(db: D1Database, coffeeId: string, limit: number, includeFeedback: boolean) {
  const result = await db
    .prepare(
      `SELECT br.id AS brewRunId, br.recipe_id AS recipeId, br.status, br.created_at AS createdAt,
              r.grinder_setting AS recipeGrinderSetting, br.actual_grinder_setting,
              r.water_ml, r.dose_g, br.brew_time_s, br.rating,
              br.feedback_raw_text, br.feedback_json,
              da.reason AS adjustmentReason, da.direction AS adjustmentDirection,
              da.previous_setting AS adjustmentFromSetting, da.next_setting AS adjustmentToSetting,
              da.confidence AS adjustmentConfidence
       FROM brew_runs br
       JOIN brew_recipes r ON r.id = br.recipe_id
       LEFT JOIN dial_in_adjustments da ON da.brew_run_id = br.id
       WHERE r.coffee_id = ?
       ORDER BY br.created_at DESC LIMIT ?`,
    )
    .bind(coffeeId, limit)
    .all<Record<string, unknown>>();

  return (result.results ?? []).map((row) => ({
    ...row,
    feedback: includeFeedback ? row.feedback_json ? JSON.parse(String(row.feedback_json)) : null : undefined,
    feedback_json: undefined,
  }));
}

type ProposalHistoryRow = {
  id: string;
  status: string;
  proposal_title: string | null;
  recipe_payload_json: string;
  created_at: string;
  selected: number;
  brew_runs: number;
};

function compactProposal(row: ProposalHistoryRow) {
  const payload = JSON.parse(row.recipe_payload_json) as Partial<RecipeProposal> & { recipe: BrewRecipe };
  const recipe = payload.recipe;
  return {
    recipeId: row.id,
    title: row.proposal_title ?? payload.title ?? null,
    status: row.status,
    selected: Boolean(row.selected),
    brewRuns: row.brew_runs,
    createdAt: row.created_at,
    primaryLever: payload.primaryLever ?? null,
    hypothesis: payload.hypothesis ?? null,
    params: {
      waterMl: recipe.waterMl,
      ratio: recipe.ratio,
      grinderSetting: recipe.grinder.setting,
      bloomTemperatureC: recipe.aiden.temperatureC,
      pulseTemperaturesC: recipe.aiden.pulseTemperaturesC ?? Array(recipe.aiden.pulseCount).fill(recipe.aiden.temperatureC),
      bloomEnabled: recipe.aiden.bloomEnabled,
      bloomRatio: recipe.aiden.bloomRatio,
      bloomDurationS: recipe.aiden.bloomDurationS,
      pulseCount: recipe.aiden.pulseCount,
      pulseIntervalS: recipe.aiden.pulseIntervalS,
    },
    recipe,
  };
}

/** Earlier proposals for one coffee, newest first, with full parameters. */
export async function getProposalHistory(db: D1Database, coffeeId: string, limit = 20) {
  const result = await db
    .prepare(
      `SELECT r.id, r.status, r.proposal_title, r.recipe_payload_json, r.created_at, r.selected,
              (SELECT COUNT(*) FROM brew_runs br WHERE br.recipe_id = r.id) AS brew_runs
       FROM brew_recipes r
       WHERE r.coffee_id = ?
       ORDER BY r.created_at DESC LIMIT ?`,
    )
    .bind(coffeeId, limit)
    .all<ProposalHistoryRow>();
  return (result.results ?? []).map(compactProposal);
}

/** Recipes sent to Aiden that have no recorded brew yet. */
export async function listUnratedAppliedRecipes(db: D1Database, coffeeId?: string, limit = 5) {
  const result = await db
    .prepare(
      `SELECT r.id AS recipeId, r.proposal_title AS title, c.id AS coffeeId, c.name AS coffeeName,
              r.grinder_setting AS grinderSetting, r.updated_at AS appliedAt
       FROM brew_recipes r JOIN coffees c ON c.id = r.coffee_id
       WHERE r.status = 'applied'
         AND (? IS NULL OR r.coffee_id = ?)
         AND NOT EXISTS (SELECT 1 FROM brew_runs br WHERE br.recipe_id = r.id)
       ORDER BY r.updated_at DESC LIMIT ?`,
    )
    .bind(coffeeId ?? null, coffeeId ?? null, limit)
    .all<{ recipeId: string; title: string | null; coffeeId: string; coffeeName: string; grinderSetting: string; appliedAt: string }>();
  return result.results ?? [];
}

export async function getAidenProfileForRecipe(db: D1Database, recipeId: string) {
  return db
    .prepare(
      `SELECT id, recipe_id, remote_profile_id, title, payload_json, payload_hash, status
       FROM aiden_profiles WHERE recipe_id = ?`,
    )
    .bind(recipeId)
    .first<AidenProfileRecord>();
}

export async function saveAidenProfileBackup(
  db: D1Database,
  profile: { id: string; title: string },
  payload: unknown,
  payloadHash: string,
) {
  const backupId = id("backup");
  await db
    .prepare(
      `INSERT INTO aiden_profile_backups
       (id, remote_profile_id, title, payload_json, raw_profile_json, payload_hash)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(remote_profile_id) DO UPDATE SET
         title = excluded.title,
         payload_json = excluded.payload_json,
         raw_profile_json = excluded.raw_profile_json,
         payload_hash = excluded.payload_hash,
         updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(backupId, profile.id, profile.title, json(payload), json(profile), payloadHash)
    .run();
  return db
    .prepare(
      `SELECT id, remote_profile_id, title, payload_json, raw_profile_json, payload_hash
       FROM aiden_profile_backups WHERE remote_profile_id = ?`,
    )
    .bind(profile.id)
    .first<AidenProfileBackupRecord>();
}

export async function getAidenProfileBackup(db: D1Database, backupId: string) {
  return db
    .prepare(
      `SELECT id, remote_profile_id, title, payload_json, raw_profile_json, payload_hash
       FROM aiden_profile_backups WHERE id = ?`,
    )
    .bind(backupId)
    .first<AidenProfileBackupRecord>();
}

export async function listAidenProfileBackups(db: D1Database) {
  const result = await db
    .prepare(
      `SELECT id, remote_profile_id, title, payload_hash, created_at, updated_at
       FROM aiden_profile_backups ORDER BY title COLLATE NOCASE ASC`,
    )
    .all<AidenProfileBackupSummary>();
  return result.results ?? [];
}

export async function saveAidenProfile(
  db: D1Database,
  recipeId: string,
  title: string,
  payload: unknown,
  payloadHash: string,
  status: AidenProfileRecord["status"],
  remoteProfileId: string | null,
) {
  const profileId = id("aiden");
  await db
    .prepare(
      `INSERT INTO aiden_profiles
       (id, recipe_id, remote_profile_id, title, payload_json, payload_hash, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(recipe_id) DO UPDATE SET
         remote_profile_id = excluded.remote_profile_id,
         title = excluded.title,
         payload_json = excluded.payload_json,
         payload_hash = excluded.payload_hash,
         status = excluded.status,
         updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(profileId, recipeId, remoteProfileId, title, json(payload), payloadHash, status)
    .run();
}

export async function updateRecipeStatus(db: D1Database, recipeId: string, status: "draft" | "applied" | "archived") {
  await db.prepare("UPDATE brew_recipes SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(status, recipeId).run();
}

export async function saveBrewRun(
  db: D1Database,
  input: {
    recipeId: string;
    actualWaterMl: number;
    actualDoseG: number;
    actualGrinderSetting: string;
    brewTimeS: number;
    rating?: number;
    feedback?: Feedback;
    adjustment?: { previousSetting: string; nextSetting: string; direction: string; reason: string; confidence: string } | null;
  },
) {
  const brewRunId = id("run");
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO brew_runs
         (id, recipe_id, status, actual_water_ml, actual_dose_g, actual_grinder_setting,
          brew_time_s, rating, feedback_raw_text, feedback_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        brewRunId,
        input.recipeId,
        input.rating ? "rated" : "completed",
        input.actualWaterMl,
        input.actualDoseG,
        input.actualGrinderSetting,
        input.brewTimeS,
        input.rating ?? null,
        input.feedback?.rawText ?? null,
        input.feedback ? json(input.feedback) : null,
      ),
  ];

  if (input.adjustment) {
    statements.push(
      db
        .prepare(
          `INSERT INTO dial_in_adjustments
           (id, recipe_id, brew_run_id, previous_setting, next_setting, direction, reason, confidence)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id("dialin"),
          input.recipeId,
          brewRunId,
          input.adjustment.previousSetting,
          input.adjustment.nextSetting,
          input.adjustment.direction,
          input.adjustment.reason,
          input.adjustment.confidence,
        ),
    );
  }

  await db.batch(statements);
  return brewRunId;
}
