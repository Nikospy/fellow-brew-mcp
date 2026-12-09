import { useState } from "react";
import { grinderNumber, type CoffeeHistoryView } from "../../apps/builders";

const LEVERS: Record<string, string> = { baseline: "baseline", grind: "grind", ratio: "ratio", temperature: "temperature", agitation: "agitation", bloom: "bloom" };

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : `${d.getMonth() + 1}/${d.getDate()}`;
};

/** Grind on X, rating on Y. The question it answers: which way do I turn the grinder. */
function DialIn({ runs }: { runs: CoffeeHistoryView["runs"] }) {
  const pts = runs
    .filter((r) => r.rating !== null)
    .map((r, i) => ({ id: r.brewRunId, grind: grinderNumber(r.grinderSetting), rating: r.rating!, at: r.createdAt, i }))
    .filter((p) => p.grind !== null);
  if (pts.length === 0) return null;
  const w = 320;
  const h = 132;
  const padL = 30;
  const padR = 12;
  const padT = 24;
  const padB = 26;
  const lo = Math.min(...pts.map((p) => p.grind!));
  const hi = Math.max(...pts.map((p) => p.grind!));
  const span = hi - lo;
  const pad = span === 0 ? 1 : span * 0.25;
  const x = (g: number) => padL + ((g - (lo - pad)) / (hi - pad - (lo + pad) + 2 * pad || 1)) * (w - padL - padR);
  const y = (r: number) => padT + (1 - (r - 1) / 4) * (h - padT - padB);
  return (
    <figure className="dial">
      <div className="dial-title">
        <span className="section-label">Dial-in</span>
        <span className="mono dial-n">{pts.length} rated</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="dial-svg" role="img" aria-label={`Dial-in chart: grind setting against rating, ${pts.length} rated brews`}>
        {[2, 3, 4].map((r) => (
          <line key={r} x1={padL} x2={w - padR} y1={y(r)} y2={y(r)} className="dial-grid" />
        ))}
        {[1, 2, 3, 4, 5].map((r) => (
          <text key={r} x={padL - 7} y={y(r) + 3.5} textAnchor="end" className="dial-axis mono">
            {r}
          </text>
        ))}
        <text x={padL} y={h - 6} className="dial-axis dial-axis-strong">
          finer · sour
        </text>
        <text x={w - padR} y={h - 6} textAnchor="end" className="dial-axis dial-axis-strong">
          bitter · coarser
        </text>
        {pts.map((p, idx) => {
          const dup = pts.slice(0, idx).filter((q) => q.grind === p.grind && q.rating === p.rating).length;
          return (
            <g key={p.id} transform={`translate(${x(p.grind!) + (dup ? (dup % 2 ? 5 : -5) * Math.ceil(dup / 2) : 0)},${y(p.rating)})`}>
              <circle r={p.rating >= 4 ? 6 : 5} className={p.rating >= 4 ? "dial-pt dial-pt-good" : p.rating <= 2 ? "dial-pt dial-pt-bad" : "dial-pt"} />
              <text className="dial-pt-label mono" y={-10} textAnchor="middle">
                {String(p.grind!)}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function Cups({ cups }: { cups: NonNullable<CoffeeHistoryView["runs"][number]["cups"]> }) {
  if (cups.length === 0) return null;
  return (
    <div className="cups" aria-label="Taste profile">
      {cups.map((c) => (
        <span className="cup" key={c.axis} title={`${c.label}: ${c.word}`}>
          <span className={`cup-label${c.axis === "bitterness" ? " cup-bitter" : ""}`}>{c.label}</span>
          <span className={`cup-cells${c.axis === "bitterness" ? " cup-bitter" : ""}`} aria-hidden="true">
            {Array.from({ length: 4 }, (_, i) => (
              <i key={i} className={i < Math.round(c.level * 4) ? "on" : ""} />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

export function CoffeeHistory({ view }: { view: CoffeeHistoryView }) {
  const [tab, setTab] = useState<"brews" | "recipes">("brews");
  const rated = view.runs.filter((r) => r.rating !== null);
  const avg = rated.length ? rated.reduce((n, r) => n + (r.rating ?? 0), 0) / rated.length : null;
  const isEmpty = view.proposals.length === 0 && view.runs.length === 0 && view.unratedApplied.length === 0;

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
        <div className="spec">
          <div className="spec-row">
            <span className="spec-label">Lot</span>
            <span className="spec-value">{view.name}</span>
          </div>
          {view.roaster ? (
            <div className="spec-row">
              <span className="spec-label">Roaster</span>
              <span className="spec-value">{view.roaster}</span>
            </div>
          ) : null}
          {view.origin ? (
            <div className="spec-row">
              <span className="spec-label">Origin</span>
              <span className="spec-value">{view.origin}</span>
            </div>
          ) : null}
          {view.process ? (
            <div className="spec-row">
              <span className="spec-label">Process</span>
              <span className="spec-value">{view.process}</span>
            </div>
          ) : null}
        </div>
        <div className="stamp">
          <span className="stamp-label">average rating</span>
          <span className="stamp-value mono">{avg === null ? "—" : `${avg.toFixed(1)}/5`}</span>
        </div>
      </header>

      {view.unratedApplied.length > 0 ? (
        <div className="banner banner-warn" role="status">
          {view.unratedApplied.length} on Aiden, not rated yet. Tell the agent how it tasted.
        </div>
      ) : null}

      <DialIn runs={view.runs} />

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "brews"} className={`tab ${tab === "brews" ? "tab-on" : ""}`} onClick={() => setTab("brews")}>
          Brews <span className="mono tab-count">{view.runs.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "recipes"} className={`tab ${tab === "recipes" ? "tab-on" : ""}`} onClick={() => setTab("recipes")}>
          Recipes <span className="mono tab-count">{view.proposals.length}</span>
        </button>
      </div>

      {tab === "brews" ? (
        <ul className="run-list">
          {view.runs.length === 0 ? <li className="empty-text">No brews logged yet.</li> : null}
          {view.runs.map((run) => (
            <li className="run" key={run.brewRunId}>
              <div className="run-main">
                <div className="run-title">
                  {run.recipeTitle ?? "Brew"} <span className="mono run-date">{fmt(run.createdAt)}</span>
                </div>
                <div className="run-sub mono">
                  {run.grinderSetting ? `grind ${run.grinderSetting}` : ""}
                  {run.brewTimeS ? ` · ${run.brewTimeS}s` : ""}
                  {run.waterMl && run.doseG ? ` · ${run.doseG}g : ${run.waterMl}ml` : ""}
                </div>
                <Cups cups={run.cups ?? []} />
                {run.adjustment?.to ? <div className="run-adj">→ grind {run.adjustment.to} · {run.adjustment.direction}</div> : null}
                {run.feedbackText ? <p className="run-note">{run.feedbackText}</p> : null}
              </div>
              {run.rating !== null ? <span className="mono run-rating">{run.rating}<span className="stat-unit">/5</span></span> : <span className="run-unrated">unrated</span>}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="run-list">
          {view.proposals.map((pr) => (
            <li className="run" key={pr.recipeId}>
              <div className="run-main">
                <div className="run-title">
                  {pr.title ?? pr.recipeId.slice(0, 8)} <span className="mono run-date">{fmt(pr.createdAt)}</span>
                </div>
                <div className="run-sub mono">
                  {LEVERS[pr.primaryLever ?? ""] ?? "—"} · {pr.status} · {pr.brewRuns} brew{pr.brewRuns === 1 ? "" : "s"}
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
