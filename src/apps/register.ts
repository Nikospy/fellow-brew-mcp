/**
 * MCP Apps: the show_* tools that open interactive views in the chat, and the single
 * HTML resource every view renders in (sandboxed iframe, MCP Apps spec).
 */
import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { errorResult, ToolError } from "../errors";
import {
  brewCardView,
  coffeeHistoryView,
  pendingFeedbackView,
  viewSummary,
  UI_URI,
  VIEW_TOOL_NAMES,
  type ViewPayload,
} from "./builders";
import uiHtml from "../../dist/ui/app.html";
import {
  findCoffeeById,
  findCoffeeForCard,
  getHistory,
  getProposalHistory,
  getRecipe,
  findSameCoffeeIds,
  listUnratedAppliedRecipes,
} from "../persistence/store";
import { coffeeHistoryInputSchema, type BrewRecipe } from "../domain";

export { UI_URI, VIEW_TOOL_NAMES };
export type { RecipeRecord };

const VIEW_META = { ui: { resourceUri: UI_URI } };
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function viewResult(view: ViewPayload) {
  return { content: [{ type: "text" as const, text: viewSummary(view) }], structuredContent: view as unknown as Record<string, unknown> };
}

function runTool(build: () => Promise<ViewPayload>) {
  return build().then(viewResult).catch(errorResult);
}

type RecipeRecord = Awaited<ReturnType<typeof getRecipe>>;
type ProposalRow = Awaited<ReturnType<typeof getProposalHistory>>[number];

function paramsOf(recipe: NonNullable<RecipeRecord>, payload: Record<string, unknown>) {
  // Proposals store the device settings under recipe.aiden, single decisions under aiden.
  const nested = payload.recipe as { aiden?: Partial<BrewRecipe["aiden"]> } | undefined;
  const aiden = nested?.aiden ?? (payload.aiden as Partial<BrewRecipe["aiden"]> | undefined);
  const pulses = aiden?.pulseTemperaturesC ?? [];
  return {
    waterMl: recipe.water_ml,
    doseG: recipe.dose_g,
    ratio: recipe.ratio,
    grinderSetting: recipe.grinder_setting,
    bloomTemperatureC: recipe.temperature_c,
    pulseTemperaturesC: pulses.length ? pulses : Array(recipe.pulse_count).fill(recipe.temperature_c),
    bloomEnabled: Boolean(recipe.bloom_enabled),
    bloomRatio: recipe.bloom_ratio,
    bloomDurationS: recipe.bloom_duration_s,
    pulseCount: recipe.pulse_count,
    pulseIntervalS: aiden?.pulseIntervalS ?? 0,
  };
}

function proposalOf(row: ProposalRow) {
  return {
    recipeId: row.recipeId,
    title: row.title,
    status: row.status,
    selected: row.selected,
    brewRuns: row.brewRuns,
    createdAt: row.createdAt,
    primaryLever: row.primaryLever,
    params: row.params,
  };
}

export function registerApps(server: McpServer, env: Env) {
  const db = () => {
    if (!env.DB) throw new ToolError("DATABASE_ERROR", "D1 binding DB is not configured.");
    return env.DB;
  };

  registerAppResource(
    server,
    "Fellow Brew views",
    UI_URI,
    { mimeType: RESOURCE_MIME_TYPE, description: "Interactive coffee views: brew recipe card, per-coffee brew history with the dial-in trend, and the pending taste-feedback checklist." },
    async () => ({
      contents: [{ uri: UI_URI, mimeType: RESOURCE_MIME_TYPE, text: uiHtml, _meta: { ui: { prefersBorder: false } } }],
    }),
  );

  registerAppTool(
    server,
    "brew_show_recipe",
    {
      title: "Show brew card",
      description:
        "Open an interactive recipe card for one recipe: every brew parameter (dose, ratio, grind, bloom and pulse temperatures), the lever under test, the hypothesis, what the cup should taste like and what would falsify it. Use after coffee_prepare_recipe to walk the user through the experiments, or before coffee_apply_recipe.",
      inputSchema: { recipeId: z.string().min(1).max(120).describe("Recipe id from coffee_prepare_recipe or coffee_get_history.") },
      _meta: VIEW_META,
      ...READ_ONLY,
    },
    async ({ recipeId }) =>
      runTool(async () => {
        const recipe = await getRecipe(db(), recipeId);
        if (!recipe) throw new ToolError("RECIPE_NOT_FOUND", `No recipe ${recipeId}.`, { recipeId }, true, [
          "List recipes with brew_show_coffee or coffee_get_history first.",
        ]);
        const brewRuns = ((await db().prepare("SELECT COUNT(*) AS n FROM brew_runs WHERE recipe_id = ?").bind(recipeId).first<{ n: number }>())?.n ?? 0) as number;
        const payload = recipe.recipe_payload_json ? (JSON.parse(recipe.recipe_payload_json) as Record<string, unknown>) : {};
        return brewCardView(
          { id: recipe.coffee_id, name: recipe.coffee_name },
          {
            recipeId: recipe.id,
            title: recipe.proposal_title ?? String(payload.title ?? recipe.id),
            status: recipe.status,
            selected: Boolean(recipe.selected),
            brewRuns: brewRuns,
            createdAt: recipe.created_at ?? "",
            primaryLever: (payload.primaryLever as string | null) ?? null,
            hypothesis: recipe.hypothesis ?? (payload.hypothesis as string | null) ?? null,
            predictedCup: (payload.predictedCup as string | null) ?? null,
            falsifiedIf: (payload.falsifiedIf as string | null) ?? null,
            tasteTarget: recipe.taste_target ?? (payload.tasteTarget as string | null) ?? null,
            confidence: recipe.confidence ?? null,
            risk: recipe.risk ?? null,
            params: paramsOf(recipe, payload),
          },
        );
      }),
  );

  registerAppTool(
    server,
    "brew_show_coffee",
    {
      title: "Show coffee history",
      description:
        "Open an interactive history for one coffee: every proposal with its parameters, every recorded brew with rating and taste feedback, a grinder dial-in trend across rated brews, and recipes applied but not yet rated. Use after coffee_get_history to show the user where dial-in stands.",
      inputSchema: coffeeHistoryInputSchema.shape,
      _meta: VIEW_META,
      ...READ_ONLY,
    },
    async (input) =>
      runTool(async () => {
        const parsed = coffeeHistoryInputSchema.parse(input);
        const database = db();
        let coffeeId: string | null = null;
        let matchedBy: "coffeeId" | "identity" | "none" = "none";
        if (parsed.coffeeId) {
          const coffee = await findCoffeeById(database, parsed.coffeeId);
          if (coffee) {
            coffeeId = parsed.coffeeId;
            matchedBy = "coffeeId";
          }
        } else if (parsed.coffee) {
          const match = await findCoffeeForCard(database, parsed.coffee);
          if (match) {
            coffeeId = match.id;
            matchedBy = "identity";
          }
        }
        if (!coffeeId) {
          return coffeeHistoryView(
            { id: parsed.coffeeId ?? "", name: parsed.coffee?.name ?? "Unknown coffee" },
            matchedBy,
            [],
            [],
            [],
          );
        }
        // Same coffee stored under another name is one history, like in coffee_get_history.
        const ids = await findSameCoffeeIds(database, coffeeId);
        const [coffee, perId] = await Promise.all([
          findCoffeeById(database, coffeeId),
          Promise.all(
            ids.map((id) =>
              Promise.all([
                getProposalHistory(database, id, 20),
                getHistory(database, id, Math.ceil((parsed.limit ?? 20) / ids.length), parsed.includeFeedback ?? true),
                listUnratedAppliedRecipes(database, id, 5),
              ]),
            ),
          ),
        ]);
        const proposals = perId.flatMap(([p]) => p);
        const runs = perId.flatMap(([, r]) => r);
        const unrated = perId.flatMap(([, , u]) => u);
        const titles = new Map(proposals.map((p) => [p.recipeId, p.title]));
        const runRows = runs.map((run) => ({ ...run, recipeTitle: titles.get(String((run as Record<string, unknown>).recipe_id)) ?? null }));
        return coffeeHistoryView(
          { id: coffeeId, name: coffee?.name ?? "", roaster: coffee?.roaster, origin: coffee?.origin, process: coffee?.process },
          matchedBy,
          proposals.map(proposalOf),
          runRows,
          unrated.map(({ recipeId, title, appliedAt }) => ({ recipeId, title, appliedAt })),
        );
      }),
  );

  registerAppTool(
    server,
    "brew_show_pending_feedback",
    {
      title: "Show pending feedback",
      description:
        "Open an interactive checklist of brews applied to Aiden that have no recorded taste rating, across all coffees. Use at the start of a conversation to collect the user's feedback and turn it into coffee_record_brew calls.",
      inputSchema: { limit: z.number().int().min(1).max(20).optional().describe("How many to show (default 10).") },
      _meta: VIEW_META,
      ...READ_ONLY,
    },
    async ({ limit }) =>
      runTool(async () => {
        const rows = await listUnratedAppliedRecipes(db(), undefined, limit ?? 10);
        return pendingFeedbackView(rows);
      }),
  );

  return server;
}
