import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
type Props = {
  playing: boolean;
  canNext: boolean;
  canPrevious: boolean;
  speed: number;
  onPlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onReset: () => void;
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
      <label className="speed-control">
        <span>Speed</span>
        <select
          aria-label="Execution speed"
          value={p.speed}
          onChange={(e) => p.onSpeed(Number(e.target.value))}
        >
          {[0.5, 1, 1.5, 2].map((speed) => (
            <option key={speed} value={speed}>
              {speed}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
