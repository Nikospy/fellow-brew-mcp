/** Records the README hero clip from the three views and converts it to a GIF. Needs ffmpeg. Run after `npm run build:ui`: node --experimental-strip-types scripts/hero.mts */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { brewCard, coffeeHistory, pendingFeedback } from "../test/e2e/fixtures.mts";

const W = 560;
const H = 520;
const html = readFileSync("dist/ui/app.html", "utf8");
const scenes: { view: string }[] = [brewCard, coffeeHistory, pendingFeedback];
const srv = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const payload = scenes[Number(url.searchParams.get("s") ?? 1) - 1] ?? brewCard;
  const inject = `<script>window.__FELLOW_PREVIEW__=${JSON.stringify({ view: payload, theme: "light" })};</script>`;
  res.writeHead(200, { "content-type": "text/html" });
  res.end(html.replace("<head>", `<head>${inject}`));
});
await new Promise<void>((done) => srv.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}/`;
mkdirSync("test-results/hero", { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: "test-results/hero", size: { width: W, height: H } } });
  const page = await ctx.newPage();
  const wait = (ms: number) => page.waitForTimeout(ms);
  const cursor = (x: number, y: number) =>
    page.evaluate(([cx, cy]) => {
      let c = document.getElementById("fcursor");
      if (!c) {
        c = document.createElement("div");
        c.id = "fcursor";
        c.style.cssText = "position:fixed;z-index:99999;width:18px;height:18px;pointer-events:none";
        c.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 1l4.5 15 3-6.5L16 8z" fill="#111" stroke="#fff" stroke-width="1.4"/></svg>';
        document.documentElement.appendChild(c);
      }
      c.style.left = `${cx}px`;
      c.style.top = `${cy}px`;
    }, [x, y]);
  // Ease-in-out, like a hand and not a teleport.
  const glideTo = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await cursor(cx, cy * e + (H - cy) * (1 - e) * 0);
      await wait(16);
    }
    return { cx, cy };
  };

  await page.goto(`${base}?s=1`);
  await page.waitForSelector(".brew-bar");
  await wait(1400);
  await cursor(W - 60, 80);
  await wait(500);
  await glideTo(".brew-bar");
  await wait(1300);
  await glideTo("text=Copy plan");
  await page.click("text=Copy plan");
  await wait(900);

  await page.goto(`${base}?s=2`);
  await page.waitForSelector(".dial-svg");
  await wait(1500);
  await glideTo(".dial-svg");
  await wait(900);
  await glideTo("role=tab[name*='Recipes']");
  await page.click("role=tab[name*='Recipes']");
  await wait(1100);
  await page.click("role=tab[name*='Brews']");
  await wait(600);

  await page.goto(`${base}?s=3`);
  await page.waitForSelector(".pending-list");
  await wait(900);
  await glideTo(".opt-good");
  await wait(400);
  await page.click(".opt-good");
  await wait(1500);

  const video = page.video()!;
  await ctx.close();
  const file = await video.path();
  mkdirSync("docs/hero", { recursive: true });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vf", "fps=10,crop=iw-48:ih-24:24:12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", "docs/hero/brew-card.gif"]);
  rmSync(file, { force: true });
  for (const leftover of readdirSync("test-results/hero")) rmSync(`test-results/hero/${leftover}`, { force: true });
} finally {
  await browser.close();
  srv.close();
}
