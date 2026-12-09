/** Screenshots of every view in light and dark, for design review. Run after `npm run build:ui`: node --experimental-strip-types scripts/shots.mts */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { brewCard, coffeeHistory, pendingFeedback } from "../test/e2e/fixtures.mts";

const html = readFileSync("dist/ui/app.html", "utf8");
const scenes: { view: string }[] = [brewCard, coffeeHistory, pendingFeedback];
const srv = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const payload = scenes[Number(url.searchParams.get("s") ?? 1) - 1] ?? brewCard;
  const theme = url.searchParams.get("t") ?? "light";
  const inject = `<script>window.__FELLOW_PREVIEW__=${JSON.stringify({ view: payload, theme })};</script>`;
  res.writeHead(200, { "content-type": "text/html" });
  res.end(html.replace("<head>", `<head>${inject}`));
});
await new Promise<void>((done) => srv.listen(0, "127.0.0.1", done));
const port = (srv.address() as { port: number }).port;
const browser = await chromium.launch({ headless: true });
mkdirSync("test-results", { recursive: true });
try {
  for (const [i, view] of scenes.entries()) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: 520, height: 760 }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.goto(`http://127.0.0.1:${port}/?s=${i + 1}&t=${theme}`);
      await page.waitForSelector(".card, .state");
      await page.waitForTimeout(400);
      await page.locator(".card, .state").screenshot({ path: `test-results/shot-${view.view}-${theme}.png` });
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  srv.close();
}
