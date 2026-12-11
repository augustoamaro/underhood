import {
  ArrowLeft,
  Atom,
  ArrowRight,
  ArrowRightToLine,
  Pause,
  Play,
  Lightbulb,
  Redo2,
} from "lucide-react";
import { SpeedMenu } from "./SpeedMenu";
type Props = {
  playing: boolean;
  canNext: boolean;
  canPrevious: boolean;
  speed: number;
  onPlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onRunToBreakpoint: () => void;
  canRunToBreakpoint: boolean;
  onNextLine: () => void;
  canNextLine: boolean;
  predicting: boolean;
  onPredict: () => void;
  score: { right: number; total: number };
  onSpeed: (speed: number) => void;
  /** React mode: whether Step stops only at React's steps. */
  reactSteps?: boolean;
  onReactSteps?: () => void;
  disabled?: boolean;
  done: boolean;
  waitingForInput?: boolean;
};
export function Controls(p: Props) {
  return (
    <div className="controls">
      <button
        className="button play-button"
        onClick={p.onPlay}
        disabled={p.disabled || p.waitingForInput}
        aria-label={
          p.playing
            ? "Pause execution"
            : p.done
              ? "Replay execution"
              : "Play execution"
        }
        title="Play / pause (Space)"
      >
        {p.playing ? (
          <Pause size={15} fill="currentColor" />
        ) : (
          <Play size={15} fill="currentColor" />
        )}{" "}
        {p.playing ? "Pause" : p.done ? "Replay" : "Play"}
      </button>
      {/* The ways to move, together and named; Reset lives apart, by the
        example, where a stray click cannot reach it. */}
      <div
        className="step-controls"
        role="group"
        aria-label="Move through the run"
      >
        <button
          className="button step-move"
          onClick={p.onPrevious}
          disabled={!p.canPrevious || p.disabled}
          aria-label="Previous step"
          title="Previous step (←)"
        >
          <ArrowLeft size={15} />
          <span className="step-name">Back</span>
        </button>
        <button
          className="button step-button"
          onClick={p.onNext}
          disabled={!p.canNext || p.disabled}
          aria-label="Next step"
          title="Next step (→)"
        >
          Step <ArrowRight size={17} />
        </button>
        <button
          className="button step-move"
          onClick={p.onNextLine}
          disabled={!p.canNextLine || p.disabled}
          aria-label="Next line"
          title="Run the rest of this line (Shift + →)"
        >
          <span className="step-name">Line</span>
          <Redo2 size={15} />
        </button>
        <button
          className="button step-move"
          onClick={p.onRunToBreakpoint}
          disabled={!p.canRunToBreakpoint || p.disabled}
          aria-label="Run to next breakpoint"
          title="Run to the next breakpoint (click a line number to set one)"
        >
          <span className="step-name">Next stop</span>
          <ArrowRightToLine size={15} />
        </button>
        {p.reactSteps !== undefined && (
          <button
            type="button"
            className="button step-scope"
            aria-label="React steps"
            aria-pressed={p.reactSteps}
            onClick={p.onReactSteps}
            title={
              p.reactSteps
                ? "Step stops only where React does something. Click to stop at every JavaScript step too."
                : "Step stops at every JavaScript step. Click to stop only where React does something."
            }
          >
            <Atom size={15} />
            <span className="step-name">React steps</span>
          </button>
        )}
      </div>
      <div className="control-divider" />
      <SpeedMenu speed={p.speed} onSpeed={p.onSpeed} />
      <button
        type="button"
        className="button predict-toggle"
        aria-pressed={p.predicting}
        onClick={p.onPredict}
        title="Guess the outcome of each step before you see it"
      >
        <Lightbulb size={15} /> Predict
        {p.predicting && p.score.total > 0 && (
          <span className="predict-score">
            {p.score.right}/{p.score.total}
          </span>
        )}
      </button>
    </div>
  );
}
