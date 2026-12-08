/**
 * E2E: the bundled single-file UI renders each view from its payload. Runs the real
 * dist/ui/app.html in headless Chromium, in the MCP Apps preview mode (no host needed).
 * Requires `npm run build:ui` first (part of `npm run test:e2e`) and `npx playwright install chromium`.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

if (!process.env.RUN_E2E) {
  describe("views e2e (skipped)", () => {
    it("is skipped without RUN_E2E=1", () => {});
  });
} else {
  const { chromium } = await import("playwright");
  const { brewCard, coffeeHistory, pendingFeedback } = await import("./fixtures.mts");

  const html = readFileSync(resolve(import.meta.dirname, "../../dist/ui/app.html"), "utf8");
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;
  let browser: Awaited<ReturnType<typeof chromium.launch>>;

  before(async () => {
    server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(html);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  async function render(view: unknown) {
    const context = await browser.newContext();
    await context.addInitScript((v) => {
      (window as unknown as { __FELLOW_PREVIEW__: unknown }).__FELLOW_PREVIEW__ = { view: v };
    }, view);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto(baseUrl);
    return { page, context, errors };
  }

  describe("brew card view", () => {
    it("renders stats, lever, hypothesis and actions", async () => {
      const { page, context, errors } = await render(brewCard);
      await page.waitForSelector(".brew-card");
      assert.match(await page.textContent(".card-title")!, /Grind finer/);
      assert.match(await page.textContent(".card-kicker")!, /Guji Ethiopia/);
      assert.match(await page.textContent(".chip-lever")!, /Grind/);
      const stats = await page.textContent(".brew-stats");
      assert.match(stats!, /18/);
      assert.match(stats!, /300/);
      assert.match(await page.textContent(".timeline")!, /Bloom 30s/);
      assert.match(await page.textContent(".section-falsify")!, /drying and bitter/);
      assert.ok(await page.isVisible("text=Copy recipe"));
      assert.deepEqual(errors, []);
      await context.close();
    });
    it("expands parameter details on demand", async () => {
      const { page, context } = await render(brewCard);
      await page.waitForSelector(".brew-card");
      assert.equal(await page.isVisible(".params-list"), false);
      await page.click(".link-btn");
      assert.match(await page.textContent(".params-list")!, /Pulse temps/);
      await context.close();
    });
  });

  describe("coffee history view", () => {
    it("renders runs, ratings, adjustment and the dial-in trend", async () => {
      const { page, context, errors } = await render(coffeeHistory);
      await page.waitForSelector(".run-list");
      assert.match(await page.textContent(".card-title")!, /Guji Ethiopia/);
      assert.match(await page.textContent(".banner-warn")!, /not yet rated/);
      assert.ok(await page.isVisible(".trend-svg"), "grinder trend chart should render");
      const runs = await page.textContent(".run-list");
      assert.match(runs!, /Sweet, juicy/);
      assert.match(runs!, /suggested: grind 4\.5/);
      assert.ok(await page.isVisible(".stars"));
      await page.click("role=tab[name*='Recipes']");
      assert.match(await page.textContent(".run-list")!, /Baseline/);
      assert.deepEqual(errors, []);
      await context.close();
    });
    it("shows the empty state for an unknown coffee", async () => {
      const { page, context } = await render({ ...coffeeHistory, coffeeId: "", proposals: [], runs: [], unratedApplied: [], matchedBy: "none", name: "Unknown coffee" });
      await page.waitForSelector(".state");
      assert.match(await page.textContent(".empty-text")!, /No history yet/);
      await context.close();
    });
  });

  describe("pending feedback view", () => {
    it("renders the checklist and drafts a rating message on click", async () => {
      const { page, context, errors } = await render(pendingFeedback);
      await page.waitForSelector(".pending-list");
      assert.match(await page.textContent(".card-title")!, /How did these brews taste/);
      assert.match(await page.textContent(".pending")!, /grind 4\.5/);
      await page.click(".opt-good");
      assert.match(await page.textContent(".pending-done")!, /Drafted in chat/);
      assert.deepEqual(errors, []);
      await context.close();
    });
    it("shows the all-caught-up state when nothing is pending", async () => {
      const { page, context } = await render({ ...pendingFeedback, recipes: [] });
      await page.waitForSelector(".state");
      assert.match(await page.textContent(".empty-title")!, /All caught up/);
      await context.close();
    });
  });
}
