import { useState } from "react";
import type { BrewCardView } from "../../apps/builders";
import type { Bridge } from "../bridge";

const LEVER_LABEL: Record<string, string> = {
  baseline: "Baseline",
  grind: "Grind",
  ratio: "Ratio",
  temperature: "Temperature",
  agitation: "Agitation",
  bloom: "Bloom",
};

/** The brew timeline: bloom, then the pulses with their temperatures, then the drawdown. */
function Timeline({ p }: { p: BrewCardView["recipe"]["params"] }) {
  const total = p.pulseIntervalS * (p.pulseCount - 1) + p.bloomDurationS;
  const events: { label: string; seconds: number; temp: number }[] = [];
  if (p.bloomEnabled && p.bloomDurationS > 0) events.push({ label: `Bloom ${p.bloomDurationS}s · ${(p.bloomRatio).toFixed(1)}:1`, seconds: 0, temp: p.bloomTemperatureC });
  for (let i = 0; i < p.pulseCount; i++) {
    events.push({ label: `Pulse ${i + 1}`, seconds: p.bloomDurationS + i * p.pulseIntervalS, temp: p.pulseTemperaturesC[i] ?? p.bloomTemperatureC });
  }
  return (
    <div className="timeline" role="img" aria-label={`Pour timeline: ${events.length} pours, ${total}s pour time`}>
      {events.map((e) => (
        <div className="tl-event" key={e.label}>
          <span className="tl-dot" style={e.temp !== p.bloomTemperatureC ? { borderColor: "var(--warn)" } : undefined} aria-hidden="true" />
          <div>
            <div className="tl-label">{e.label}</div>
            <div className="tl-sub">
              {e.seconds > 0 ? `at ${e.seconds}s · ` : ""}
              {e.temp}°C
            </div>
          </div>
        </div>
      ))}
      <div className="tl-total">{total}s pour time</div>
    </div>
  );
}

export function BrewCard({ view, bridge }: { view: BrewCardView; bridge: Bridge | null }) {
  const { coffee, recipe } = view;
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const dose = recipe.params.doseG;
  const water = recipe.params.waterMl;
  const p = recipe.params;

  const copySummary = () => {
    const lines = [
      `${recipe.title} — ${coffee.name}`,
      `${dose}g · 1:${p.ratio} · ${water}ml`,
      `Grind: ${p.grinderSetting}`,
      p.bloomEnabled ? `Bloom: ${p.bloomDurationS}s at ${p.bloomTemperatureC}°C (${p.bloomRatio}:1)` : "No bloom",
      `Pulses: ${p.pulseCount}${p.pulseTemperaturesC.some((t) => t !== p.bloomTemperatureC) ? ` at ${p.pulseTemperaturesC.join("/")}°C` : ` at ${p.bloomTemperatureC}°C`}`,
    ];
    navigator.clipboard?.writeText(lines.join("\n")).then(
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
        <div>
          <div className="card-kicker">{coffee.name}</div>
          <h2 className="card-title">{recipe.title}</h2>
        </div>
        {recipe.primaryLever && recipe.primaryLever !== "baseline" ? (
          <span className={`chip chip-lever`} title="The one variable this recipe tests against the others">
            {LEVER_LABEL[recipe.primaryLever] ?? recipe.primaryLever}
          </span>
        ) : (
          <span className="chip">Baseline</span>
        )}
      </header>

      <div className="brew-stats" role="list">
        <div className="stat" role="listitem">
          <div className="stat-value">{dose}<span className="stat-unit">g</span></div>
          <div className="stat-label">coffee</div>
        </div>
        <div className="stat" role="listitem">
          <div className="stat-value">{water}<span className="stat-unit">ml</span></div>
          <div className="stat-label">water</div>
        </div>
        <div className="stat" role="listitem">
          <div className="stat-value">1:{p.ratio}</div>
          <div className="stat-label">ratio</div>
        </div>
        <div className="stat" role="listitem">
          <div className="stat-value stat-grind" title={p.grinderSetting}>{p.grinderSetting}</div>
          <div className="stat-label">grind</div>
        </div>
      </div>

      <Timeline p={p} />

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

      {recipe.status === "applied" ? (
        <div className="banner banner-ok" role="status">
          Sent to Aiden{recipe.brewRuns > 0 ? ` · ${recipe.brewRuns} brew(s) recorded` : " · waiting for your first brew"}
        </div>
      ) : (
        <div className="card-actions">
          <button type="button" className="btn btn-primary" onClick={() => bridge?.sendMessage(`Apply "${recipe.title}" (${recipe.recipeId}) to Aiden.`)}>
            Brew this on Aiden
          </button>
          <button type="button" className="btn" onClick={copySummary}>{copied ? "Copied ✓" : "Copy recipe"}</button>
        </div>
      )}

      {recipe.status === "applied" && (
        <div className="card-actions">
          <button type="button" className="btn" onClick={() => bridge?.sendMessage(`Rate the brew of "${recipe.title}" (${recipe.recipeId}).`)}>
            Rate this brew
          </button>
        </div>
      )}

      <button type="button" className="link-btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Hide details" : "All parameters"}
      </button>
      {expanded ? (
        <dl className="params-list">
          {([
            ["Bloom", p.bloomEnabled ? `${p.bloomDurationS}s · ${p.bloomRatio}:1 · ${p.bloomTemperatureC}°C` : "off"],
            ["Pulses", `${p.pulseCount}${p.pulseIntervalS ? ` · every ${p.pulseIntervalS}s` : ""}`],
            ["Pulse temps", `${p.pulseTemperaturesC.join(" / ")} °C`],
            ["Dose : water", `${dose} g : ${water} ml`],
            ["Confidence", recipe.confidence ?? "—"],
            ["Risk", recipe.risk ?? "—"],
            ...(recipe.tasteTarget ? [["Taste target", recipe.tasteTarget]] : []),
          ] as [string, string][])
            .map(([k, val]) => (
              <div className="param-row" key={String(k)}>
                <dt>{String(k)}</dt>
                <dd>{String(val)}</dd>
              </div>
            ))}
        </dl>
      ) : null}
    </section>
  );
}
