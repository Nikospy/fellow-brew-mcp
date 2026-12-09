import { useState } from "react";
import type { BrewCardView } from "../../apps/builders";
import type { Bridge } from "../bridge";

const LEVER_LABEL: Record<string, string> = {
  baseline: "baseline",
  grind: "grind",
  ratio: "ratio",
  temperature: "temperature",
  agitation: "agitation",
  bloom: "bloom",
};

type Pour = { key: string; label: string; ml: number; atS: number; temp: number; seconds: number };

/**
 * The pour plan on a water axis: each segment is as wide as the water it holds, labelled with
 * the moment it starts and its temperature. Aiden splits the post-bloom water evenly across pulses.
 */
export function poursOf(p: BrewCardView["recipe"]["params"], doseG: number): Pour[] {
  const bloomMl = p.bloomEnabled ? doseG * p.bloomRatio : 0;
  const perPulse = (p.waterMl - bloomMl) / Math.max(1, p.pulseCount);
  const out: Pour[] = [];
  if (bloomMl > 0) out.push({ key: "bloom", label: "Bloom", ml: bloomMl, atS: 0, temp: p.bloomTemperatureC, seconds: p.bloomDurationS });
  for (let i = 0; i < p.pulseCount; i++) {
    out.push({ key: `p${i}`, label: `P${i + 1}`, ml: perPulse, atS: p.bloomEnabled ? p.bloomDurationS + i * p.pulseIntervalS : i * p.pulseIntervalS, temp: p.pulseTemperaturesC[i] ?? p.bloomTemperatureC, seconds: 0 });
  }
  return out;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function BrewBar({ p, dose }: { p: BrewCardView["recipe"]["params"]; dose: number }) {
  const pours = poursOf(p, dose);
  const temps = pours.map((x) => x.temp);
  const hot = Math.max(...temps);
  const cold = Math.min(...temps);
  const last = pours[pours.length - 1];
  const end = last.atS;
  return (
    <div className="bar-wrap">
      <div className="brew-bar" role="img" aria-label={`Pour plan: ${pours.map((x) => `${x.label} ${Math.round(x.ml)} ml at ${mmss(x.atS)}, ${x.temp}°C`).join("; ")}. All water in by ${mmss(end)}.`}>
        {pours.map((pour) => {
          const heat = hot === cold ? 0.55 : 0.25 + (0.6 * (pour.temp - cold)) / (hot - cold);
          return (
            <div className={`segment ${pour.key === "bloom" ? "segment-bloom" : ""}`} style={{ width: `${(pour.ml / p.waterMl) * 100}%` }}>
              <div className="fill" style={{ opacity: heat }} />
              <div className="segment-label">
                <b>{pour.label}</b>
                <span className="mono">{Math.round(pour.ml)} ml</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bar-time">
        {pours.map((pour) => (
          <span key={pour.key} className="mono bar-tick" style={{ left: `${pours.slice(0, pours.indexOf(pour)).reduce((n, x) => n + x.ml, 0) / p.waterMl * 100}%` }}>
            {mmss(pour.atS)}
          </span>
        ))}
        <span className="bar-temps mono">
          {cold === hot ? `${hot}°C` : `${cold}–${hot}°C`}
        </span>
      </div>
    </div>
  );
}

export function BrewCard({ view, bridge }: { view: BrewCardView; bridge: Bridge | null }) {
  const { coffee, recipe } = view;
  const [copied, setCopied] = useState(false);
  const p = recipe.params;
  const applied = recipe.status === "applied";

  const copySummary = () => {
    const pours = poursOf(p, p.doseG)
      .map((x) => `${x.label} ${Math.round(x.ml)}ml @${mmss(x.atS)} ${x.temp}°C`)
      .join(" | ");
    navigator.clipboard?.writeText(`${recipe.title} — ${coffee.name}\n${p.doseG}g : ${p.waterMl}ml (1:${p.ratio}) · grind ${p.grinderSetting}\n${pours}`).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => {},
    );
  };

  return (
    <section className="card brew-card" aria-label={`Recipe ${recipe.title}`}>
      <header className="card-head">
        <div className="spec">
          <div className="spec-row">
            <span className="spec-label">Lot</span>
            <span className="spec-value">{coffee.name}</span>
          </div>
          {coffee.roaster ? (
            <div className="spec-row">
              <span className="spec-label">Roaster</span>
              <span className="spec-value">{coffee.roaster}</span>
            </div>
          ) : null}
          {coffee.origin ? (
            <div className="spec-row">
              <span className="spec-label">Origin</span>
              <span className="spec-value">{coffee.origin}</span>
            </div>
          ) : null}
        </div>
        <div className="stamp">
          <span className="stamp-label">variable</span>
          <span className="stamp-value">{LEVER_LABEL[recipe.primaryLever ?? ""] ?? recipe.primaryLever ?? "—"}</span>
        </div>
      </header>

      <h2 className="card-title">{recipe.title}</h2>

      <div className="brew-stats">
        <div className="stat">
          <div className="stat-value mono">{p.doseG}<span className="stat-unit">g</span></div>
          <div className="stat-label">dose</div>
        </div>
        <div className="stat">
          <div className="stat-value mono">{p.waterMl}<span className="stat-unit">ml</span></div>
          <div className="stat-label">water</div>
        </div>
        <div className="stat">
          <div className="stat-value mono">1:{p.ratio}</div>
          <div className="stat-label">ratio</div>
        </div>
        <div className="stat">
          <div className="stat-value mono">{p.grinderSetting}</div>
          <div className="stat-label">grind</div>
        </div>
      </div>

      <BrewBar p={p} dose={p.doseG} />

      {recipe.hypothesis || recipe.predictedCup ? (
        <div className="card-sections">
          {recipe.hypothesis ? (
            <div className="section">
              <div className="section-label">Hypothesis</div>
              <p>{recipe.hypothesis}</p>
            </div>
          ) : null}
          {recipe.predictedCup ? (
            <div className="section">
              <div className="section-label">Predicted cup</div>
              <p>{recipe.predictedCup}</p>
            </div>
          ) : null}
          {recipe.falsifiedIf ? (
            <div className="section section-falsify">
              <div className="section-label">Falsified if</div>
              <p>{recipe.falsifiedIf}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {applied ? (
        <div className="banner banner-ok" role="status">
          On Aiden{recipe.brewRuns > 0 ? ` · ${recipe.brewRuns} brew${recipe.brewRuns > 1 ? "s" : ""} logged` : " · no brew logged yet"}
        </div>
      ) : null}

      <div className="card-actions">
        {!applied ? (
          <button type="button" className="btn btn-primary" onClick={() => bridge?.sendMessage(`Apply "${recipe.title}" (${recipe.recipeId}) to Aiden.`)}>
            Send to Aiden
          </button>
        ) : null}
        {applied ? (
          <button type="button" className="btn btn-primary" onClick={() => bridge?.sendMessage(`Log a brew of "${recipe.title}" (${recipe.recipeId}).`)}>
            Log a brew
          </button>
        ) : null}
        <button type="button" className="btn" onClick={copySummary}>{copied ? "Copied" : "Copy plan"}</button>
      </div>
    </section>
  );
}
