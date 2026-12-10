# Fellow Brew MCP

A thinking partner for pour-over coffee on the [Fellow Aiden](https://fellowproducts.com/pages/aiden) roaster — an MCP server whose answers are **interactive apps in the chat**, not JSON dumps.

You show it a bag of coffee (any vision-capable chat client), it researches the bean, proposes 2–5 *perceptibly different* brew experiments, sends the chosen one to your Aiden, tracks every brew you make, and learns from how each cup tasted.

<p align="center">
  <img src="docs/hero/brew-card.gif" alt="A brew recipe card rendered in the chat: dose, ratio, grind, bloom and pulse temperatures, with the lever under test highlighted." width="520">
</p>

## Why this one

Most coffee "integrations" stop at sending a profile to the machine. This server is built around the loop that actually improves your cup:

- **Experiments, not recipes.** The agent authors a set of 2–5 brews that differ by a *perceptible* threshold (grind ≥0.5, ratio ≥1, temp ≥3 °C, pulses, bloom). A set where two cups would taste the same is rejected with `PROPOSAL_SET_TOO_SIMILAR` — so you never waste a bag re-brewing the same coffee.
- **Dial-in history that survives the bag.** Every brew, rating and taste note is stored per coffee *identity* — the same bean saved under a different name is matched by taste and merged. A grinder-trend chart shows where your dial-in stands.
- **The guardrails are deterministic.** The LLM proposes; the server validates Aiden/Opus ranges, recomputes `dose = water / ratio`, and flags repeats. It never invents parameters, and it never starts a brew without your explicit confirmation.
- **Answers are apps.** `brew_show_*` tools render interactive cards in the chat: a recipe card with the full pour timeline, a per-coffee history with the dial-in trend, and a pending-feedback checklist that drafts ratings for you.
- **Safe by construction.** Credentials are server secrets, backups are local-first, restores reconcile by title to avoid duplicate Aiden profiles, and every state-changing tool is idempotent with an operation log.

## The views

| Tool | What you get |
|---|---|
| `brew_show_recipe` | Recipe card: dose, ratio, grind, bloom + per-pulse temperatures on a timeline, the lever under test, hypothesis, predicted cup, falsification condition. One click drafts the apply or the rating. |
| `brew_show_coffee` | Per-coffee history: all proposals, all brews with ratings and taste tags, suggested adjustments, and a grinder dial-in trend across rated cups. |
| `brew_show_pending_feedback` | Checklist of brews applied to Aiden without a rating; pick "too sour / bitter / thin / good" and the rating message is drafted in the chat. |

## How it works

```text
Chat client (vision + research + LLM)
        |  MCP Streamable HTTP /mcp  (Bearer token)
        v
Cloudflare Worker
  |-- 10 coffee + Aiden tools        (agent-facing workflow)
  |-- 3 brew_show_* app tools        (interactive views in the chat)
  |-- Recipe Guardrail Engine        (deterministic validation, no creative decisions)
  |-- D1 storage                     (coffees, recipes, brews, feedback, backups, operation log)
  `-- FellowAidenClient (HTTPS)      (profile sync, never starts a brew)
```

The division of labor is deliberate: the **agent** does vision, research and hypothesis; the **server** does validation, persistence and device I/O; the **user** picks the recipe. The same workflow text ships as the server `instructions`, an MCP prompt (`coffee_recipe_workflow`), and `AGENT_INSTRUCTIONS.md` — a contract test keeps the three from drifting.

## Requirements

- A Fellow Aiden roaster (firmware with the HTTPS API — see `AIDEN_ADAPTER.md`)
- A Cloudflare account with Workers + D1 (free tier is enough)
- Any MCP client that supports MCP Apps for the interactive views (Claude, ChatGPT, VS Code); every other tool works in plain text clients too

## Setup

```sh
npm install
cp .dev.vars.example .dev.vars   # set MCP_AUTH_TOKEN (and FELLOW_EMAIL/FELLOW_PASSWORD for Aiden sync)
npm run typecheck && npm test
```

Create the database and run locally:

```sh
npx wrangler d1 create fellow-brew
cp wrangler.jsonc wrangler.local.jsonc   # gitignored; put the database id here
npx wrangler d1 migrations apply fellow-brew --local
npm run dev                          # http://localhost:8787/mcp
```

Deploy:

```sh
npx wrangler d1 migrations apply fellow-brew --remote -c wrangler.local.jsonc
npx wrangler secret put MCP_AUTH_TOKEN -c wrangler.local.jsonc
npx wrangler secret put FELLOW_EMAIL -c wrangler.local.jsonc
npx wrangler secret put FELLOW_PASSWORD -c wrangler.local.jsonc
npm run deploy                       # builds the UI bundle, then deploys the worker
```

Point your MCP client at `https://<worker>/mcp` with `Authorization: Bearer <MCP_AUTH_TOKEN>`.

## Tests

```sh
npm test        # 29 unit tests: guardrails, diversity, identity, adapters, view builders
npm run test:e2e  # 6 browser tests: the three views render from real-shaped data, interact, and never log console errors
```

The e2e suite runs the real built UI bundle in headless Chromium via the MCP Apps preview mode.

## Aiden safety model

- `coffee_apply_recipe` writes the profile only after the user confirms; a timeout is treated as *unknown*, never failed — the next call reconciles by stable title instead of creating a duplicate.
- Backups (`aiden_backup_profiles`) are read-only against the device; restores require explicit confirmation and reconcile by title first.
- No tool starts a brew, deletes a profile, runs SQL or exposes a shell. That is a stated non-goal, not a missing feature.

See `API.md` for every tool's contract, `ARCHITECTURE.md` for the design, and `AIDEN_ADAPTER.md` for the device protocol notes.

## License

MIT
