import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { BrewCardView, CoffeeHistoryView, PendingFeedbackView } from "../apps/builders";
import { type Bridge, connect } from "./bridge";
import { BrewCard } from "./views/BrewCard";
import { CoffeeHistory } from "./views/CoffeeHistory";
import { PendingFeedback } from "./views/PendingFeedback";
import "./styles/app.css";

type Phase =
  | { kind: "connecting" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "cancelled" }
  | { kind: "ready"; view: BrewCardView | CoffeeHistoryView | PendingFeedbackView };

function Root() {
  const [phase, setPhase] = useState<Phase>({ kind: "connecting" });
  const [bridge, setBridge] = useState<Bridge | null>(null);

  useEffect(() => {
    connect({
      onResult: (r) => {
        const view = r.structured as BrewCardView | CoffeeHistoryView | PendingFeedbackView | undefined;
        if (r.isError || !view?.view) {
          setPhase({ kind: "error", message: r.text || "The tool returned no view." });
          return;
        }
        setPhase({ kind: "ready", view });
      },
      onCancelled: () => setPhase((p) => (p.kind === "ready" ? p : { kind: "cancelled" })),
      onHost: () => {},
    })
      .then((b) => {
        setBridge(b);
        setPhase((p) => (p.kind === "connecting" ? { kind: "loading" } : p));
      })
      .catch((err) => setPhase({ kind: "error", message: `Could not connect to the host: ${(err as Error).message}` }));
  }, []);

  if (phase.kind === "ready") {
    const v = phase.view;
    return (
      <main className="app">
        {v.view === "brew-card" ? <BrewCard view={v} bridge={bridge} /> : null}
        {v.view === "coffee-history" ? <CoffeeHistory view={v} /> : null}
        {v.view === "pending-feedback" ? <PendingFeedback view={v} bridge={bridge} /> : null}
      </main>
    );
  }
  return (
    <main className="app app-state" aria-busy={phase.kind === "loading" || phase.kind === "connecting"}>
      {phase.kind === "error" ? (
        <div className="state state-error" role="alert">
          <p className="empty-title">Could not load this view</p>
          <p className="empty-text">{phase.message}</p>
        </div>
      ) : phase.kind === "cancelled" ? (
        <div className="state">
          <p className="empty-text">The request was cancelled.</p>
        </div>
      ) : (
        <div className="state">
          <span className="loader" aria-hidden="true" />
          <p className="empty-text">{phase.kind === "loading" ? "Pouring your coffee data…" : "Connecting…"}</p>
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
