import { useState } from "react";
import type { PendingFeedbackView } from "../../apps/builders";
import type { Bridge } from "../bridge";

const QUESTIONS = [
  { key: "sour", label: "Too sour / under-extracted" },
  { key: "bitter", label: "Bitter / over-extracted" },
  { key: "weak", label: "Thin or weak" },
  { key: "good", label: "Good as it is" },
] as const;

/** Checklist of applied-but-unrated brews; picking a symptom drafts the message to the agent. */
export function PendingFeedback({ view, bridge }: { view: PendingFeedbackView; bridge: Bridge | null }) {
  const [picked, setPicked] = useState<Record<string, string>>({});

  if (view.recipes.length === 0) {
    return (
      <section className="card" aria-label="Pending feedback">
        <div className="state">
          <p className="empty-title">All caught up</p>
          <p className="empty-text">Every brew applied to Aiden has a recorded rating. New recipes can learn from all of them.</p>
        </div>
      </section>
    );
  }

  const send = (recipeId: string, title: string | null, symptom: string) => {
    const what: Record<string, string> = {
      sour: "tasted too sour / under-extracted",
      bitter: "tasted bitter / over-extracted",
      weak: "tasted thin or weak",
      good: "tasted good",
    };
    bridge?.sendMessage(`Rate my brew of "${title ?? recipeId}": it ${what[symptom]}.`);
  };

  return (
    <section className="card" aria-label="Pending feedback">
      <header className="card-head">
        <div>
          <div className="card-kicker">Applied to Aiden, waiting for your verdict</div>
          <h2 className="card-title">How did these brews taste?</h2>
        </div>
        <span className="chip">{view.recipes.length}</span>
      </header>
      <ul className="pending-list">
        {view.recipes.map((r) => {
          const chosen = picked[r.recipeId];
          return (
            <li className="pending" key={r.recipeId}>
              <div className="run-main">
                <div className="run-title">{r.title ?? r.recipeId.slice(0, 8)}</div>
                <div className="run-sub">
                  {r.coffeeName} · grind {r.grinderSetting} · applied {r.appliedAt.slice(0, 10)}
                  {r.ageDays >= 1 ? ` · ${r.ageDays}d ago` : ""}
                </div>
                {chosen ? (
                  <div className="pending-done" role="status">
                    Drafted in chat — finish the rating there to record it.
                  </div>
                ) : (
                  <div className="pending-options" role="group" aria-label={`How did ${r.title ?? r.recipeId} taste?`}>
                    {QUESTIONS.map((q) => (
                      <button
                        type="button"
                        key={q.key}
                        className={`opt ${q.key === "good" ? "opt-good" : ""}`}
                        onClick={() => {
                          setPicked((p) => ({ ...p, [r.recipeId]: q.key }));
                          send(r.recipeId, r.title, q.key);
                        }}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
