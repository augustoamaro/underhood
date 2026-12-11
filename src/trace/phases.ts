import type { TraceStep } from "./events";

/** The stops of React's work, in the order every commit goes through them. */
export const PHASES = [
  "trigger",
  "queue",
  "render",
  "compare",
  "commit",
  "effects",
] as const;
export type Phase = (typeof PHASES)[number];

/**
 * The stop on the rail for every step of a React trace. React's own steps
 * set it; any other step (the JavaScript of a handler, of a component, of an
 * effect) is in the stop it happens in. Before the first render, and while
 * the page waits for the learner, there is none.
 */
export function tracePhases(steps: TraceStep[]): (Phase | undefined)[] {
  let phase: Phase | undefined;
  return steps.map(({ event }) => {
    switch (event.type) {
      case "interaction":
      case "dequeued":
        // A click, or a timer or promise callback: code that may ask for
        // updates runs outside React.
        phase = "trigger";
        break;
      case "state-queue":
        // An effect asking for more is still the effect running.
        if (phase !== "effects") phase = "trigger";
        break;
      case "batch":
        phase = "queue";
        break;
      case "render":
      case "render-skip":
      case "render-bailout":
      case "hook-state":
        phase = "render";
        break;
      case "compare":
        phase = "compare";
        break;
      case "dom-create":
      case "dom-text":
      case "dom-attribute":
      case "dom-move":
      case "dom-remove":
        phase = "commit";
        break;
      case "effect-run":
      case "effect-cleanup":
        phase = "effects";
        break;
      case "wait-interaction":
      case "submit-reload":
      case "complete":
        phase = undefined;
        break;
    }
    return phase;
  });
}
