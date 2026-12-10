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
    it("renders the label header, stats, pour plan and actions", async () => {
      const { page, context, errors } = await render(brewCard);
      await page.waitForSelector(".brew-card");
      assert.match(await page.textContent(".spec")!, /Guji Ethiopia/);
      assert.match(await page.textContent(".card-title")!, /Grind finer/);
      assert.match(await page.textContent(".stamp")!, /grind/);
      const stats = await page.textContent(".brew-stats");
      assert.match(stats!, /18/);
      assert.match(stats!, /300/);
      // bloom = 18 g × 2.5 = 45 ml; the other 255 ml is split across two pulses
      assert.match(await page.textContent(".brew-bar")!, /Bloom45 mlP1128 mlP2128 ml/);
      assert.match(await page.textContent(".bar-time")!, /0:00.*0:30.*1:15/);
      assert.match(await page.textContent(".section-falsify")!, /drying and bitter/);
      assert.ok(await page.isVisible("text=Send to Aiden"));
      assert.deepEqual(errors, []);
      await context.close();
    });
    it("an applied recipe offers logging a brew instead of sending", async () => {
      const { page, context } = await render({ ...brewCard, recipe: { ...brewCard.recipe, status: "applied", brewRuns: 2 } });
      await page.waitForSelector(".brew-card");
      assert.equal(await page.isVisible("text=Send to Aiden"), false);
      assert.match(await page.textContent(".banner-ok")!, /2 brews logged/);
      await context.close();
    });
  });

  describe("coffee history view", () => {
    it("renders runs, ratings, adjustment and the dial-in trend", async () => {
      const { page, context, errors } = await render(coffeeHistory);
      await page.waitForSelector(".run-list");
      assert.match(await page.textContent(".spec")!, /Guji Ethiopia/);
      assert.match(await page.textContent(".stamp-value")!, /3\.5\/5/, "average of 5,4,2,3");
      assert.equal(await page.locator(".banner-warn").count(), 0);
      assert.ok(await page.locator(".cup").count() >= 4, "cup grid from feedback");
      assert.ok(await page.isVisible(".dial-svg"), "dial-in chart should render");
      const outside = await page.$$eval(".dial-svg .dial-pt", (points) => points.filter((point) => {
        const dot = point.getBoundingClientRect();
        const chart = point.closest("svg")!.getBoundingClientRect();
        return dot.left < chart.left || dot.right > chart.right;
      }).length);
      assert.equal(outside, 0, "every rated brew should sit inside the chart");
      assert.match(await page.textContent(".run-list")!, /grind 4\.4 · 168s · 18g : 300ml/, "row fields from the snake_case D1 row");
      const runs = await page.textContent(".run-list");
      assert.match(runs!, /Sweet, juicy/);
      assert.match(runs!, /→ grind 5\.4/);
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
