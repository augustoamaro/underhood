import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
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
  onReset: () => void;
  onRunToBreakpoint: () => void;
  canRunToBreakpoint: boolean;
  onSpeed: (speed: number) => void;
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
      <div className="step-controls">
        <button
          className="icon-button"
          onClick={p.onPrevious}
          disabled={!p.canPrevious || p.disabled}
          aria-label="Previous step"
          title="Previous step (←)"
        >
          <ArrowLeft size={17} />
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
          className="icon-button"
          onClick={p.onRunToBreakpoint}
          disabled={!p.canRunToBreakpoint || p.disabled}
          aria-label="Run to next breakpoint"
          title="Run to the next breakpoint (click a line number to set one)"
        >
          <SkipForward size={16} />
        </button>
      </div>
      <button
        className="icon-button reset-button"
        onClick={p.onReset}
        aria-label="Reset execution"
        title="Reset (R)"
      >
        <RotateCcw size={16} />
      </button>
      <div className="control-divider" />
      <SpeedMenu speed={p.speed} onSpeed={p.onSpeed} />
    </div>
  );
}
