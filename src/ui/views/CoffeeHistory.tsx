import { useMemo, useState } from "react";
import { grinderNumber, type CoffeeHistoryView } from "../../apps/builders";

const LEVERS: Record<string, string> = {
  baseline: "Baseline",
  grind: "Grind",
  ratio: "Ratio",
  temperature: "Temp",
  agitation: "Agitation",
  bloom: "Bloom",
};

function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return <span className="stars stars-none">not rated</span>;
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5`}>
      {"★".repeat(Math.round(rating))}
      <span className="stars-off">{"★".repeat(5 - Math.round(rating))}</span>
    </span>
  );
}

/** Grinder dial-in trend across rated brews, oldest → newest, in the order shown. */
function DialTrend({ runs }: { runs: CoffeeHistoryView["runs"] }) {
  const points = useMemo(
    () =>
      [...runs]
        .filter((r) => r.rating !== null)
        .map((r) => ({ grind: grinderNumber(r.grinderSetting), rating: r.rating!, at: r.createdAt }))
        .filter((p) => p.grind !== null),
    [runs],
  );
  if (points.length < 2) return null;
  const grinds = points.map((p) => p.grind!);
  const min = Math.min(...grinds);
  const max = Math.max(...grinds);
  const span = max - min || 1;
  const w = 220;
  const h = 56;
  const path = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * (w - 16) + 8;
      const y = h - 10 - ((p.grind! - min) / span) * (h - 20);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <figure className="trend" aria-label={`Grinder trend across ${points.length} rated brews`}>
      <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg" role="presentation">
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        {points.map((p, i) => {
          const x = (i / (points.length - 1)) * (w - 16) + 8;
          const y = h - 10 - ((p.grind! - min) / span) * (h - 20);
          return <circle key={i} cx={x} cy={y} r="3.5" className={p.rating >= 4 ? "dot dot-good" : p.rating <= 2 ? "dot dot-bad" : "dot"} />;
        })}
      </svg>
      <figcaption>
        Grind setting per rated brew — <span className="dot-key dot-good" /> good cup · <span className="dot-key dot-bad" /> poor cup. Grind window {min}–{max}.
      </figcaption>
    </figure>
  );
}

export function CoffeeHistory({ view }: { view: CoffeeHistoryView }) {
  const [tab, setTab] = useState<"brews" | "proposals">("brews");
  const rated = view.runs.filter((r) => r.rating !== null);
  const best = rated.reduce<CoffeeHistoryView["runs"][number] | null>((top, r) => (!top || (r.rating ?? 0) > (top.rating ?? 0) ? r : top), null);
  const isEmpty = !view.coffeeId || (view.proposals.length === 0 && view.runs.length === 0 && view.unratedApplied.length === 0);

  if (isEmpty) {
    return (
      <section className="card" aria-label="Coffee history">
        <div className="state">
          <p className="empty-title">{view.name}</p>
          <p className="empty-text">No history yet. Prepare a recipe set for this coffee and it will show up here.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="card" aria-label={`History of ${view.name}`}>
      <header className="card-head">
        <div>
          <div className="card-kicker">
            {view.roaster ? `${view.roaster} · ` : ""}
            {view.matchedBy === "identity" ? "matched by taste identity" : view.matchedBy === "coffeeId" ? "" : "unmatched"}
          </div>
          <h2 className="card-title">{view.name}</h2>
        </div>
        {best ? (
          <span className="chip" title={`Best rated: ${best.recipeTitle ?? best.recipeId}`}>
            Best: {best.rating}/5
          </span>
        ) : null}
      </header>

      {view.unratedApplied.length > 0 ? (
        <div className="banner banner-warn" role="status">
          {view.unratedApplied.length} brew{view.unratedApplied.length > 1 ? "s" : ""} applied to Aiden, not yet rated — tell the agent how they tasted.
        </div>
      ) : null}

      <DialTrend runs={view.runs} />

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "brews"} className={`tab ${tab === "brews" ? "tab-on" : ""}`} onClick={() => setTab("brews")}>
          Brews <span className="tab-count">{view.runs.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "proposals"} className={`tab ${tab === "proposals" ? "tab-on" : ""}`} onClick={() => setTab("proposals")}>
          Recipes <span className="tab-count">{view.proposals.length}</span>
        </button>
      </div>

      {tab === "brews" ? (
        <ul className="run-list">
          {view.runs.length === 0 ? <li className="empty-text">No brews recorded yet.</li> : null}
          {view.runs.map((run) => (
            <li className="run" key={run.brewRunId}>
              <div className="run-main">
                <div className="run-title">
                  {run.recipeTitle ?? "Brew"} <span className="run-date">{run.createdAt.slice(0, 10)}</span>
                </div>
                <div className="run-sub">
                  {run.grinderSetting ? `grind ${run.grinderSetting}` : "grind —"}
                  {run.brewTimeS ? ` · ${run.brewTimeS}s` : ""}
                  {run.waterMl && run.doseG ? ` · ${run.doseG}g / ${run.waterMl}ml` : ""}
                </div>
                {run.feedbackTags?.length ? <div className="run-tags">{run.feedbackTags.map((t) => <span className="tag" key={t}>{t}</span>)}</div> : null}
                {run.adjustment?.to ? (
                  <div className="run-adj">→ suggested: grind {run.adjustment.to} ({run.adjustment.direction})</div>
                ) : null}
                {run.feedbackText ? <p className="run-note">{run.feedbackText}</p> : null}
              </div>
              <Stars rating={run.rating} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="run-list">
          {view.proposals.map((pr) => (
            <li className="run" key={pr.recipeId}>
              <div className="run-main">
                <div className="run-title">
                  {pr.title ?? pr.recipeId.slice(0, 8)} <span className="run-date">{pr.createdAt.slice(0, 10)}</span>
                </div>
                <div className="run-sub">
                  {pr.primaryLever ? LEVERS[pr.primaryLever] ?? pr.primaryLever : "—"} · {pr.brewRuns} brew{pr.brewRuns === 1 ? "" : "s"} · {pr.status}
                </div>
              </div>
              {pr.selected ? <span className="chip">picked</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
