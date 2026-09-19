"use client";
import { useState } from "react";
import { MotionConfig } from "framer-motion";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Command,
  Keyboard,
  Play,
} from "lucide-react";
import { examples } from "./examples/examples";
import { JourneyContext } from "./animation/useJourney";
import { TransferDock } from "./visualization/TransferDock";
import { Controls } from "./components/Controls";
import { CurrentStep } from "./components/CurrentStep";
import { HelpDialog } from "./components/HelpDialog";
import { CodePanel } from "./visualization/CodePanel";
import { MovingValue } from "./visualization/MovingValue";
import { InputPanel } from "./visualization/InputPanel";
import { useExecutionSession } from "./hooks/useExecutionSession";
import { ExecutionCanvas } from "./visualization/ExecutionCanvas";
import { ExecutionTimeline } from "./components/ExecutionTimeline";

const startingExample = examples[2];
export default function App() {
  const [exampleId, setExampleId] = useState<string>(startingExample.id);
  const [code, setCode] = useState<string>(startingExample.code);
  const [draft, setDraft] = useState<string>(startingExample.code);
  const [editing, setEditing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [focusPath, setFocusPath] = useState(true);
  const example = examples.find((e) => e.id === exampleId);
  const {
    trace,
    index,
    playing,
    setPlaying,
    speed,
    setSpeed,
    revision,
    event,
    journey,
    state,
    pendingInput,
    hasInput,
    hasRecordedInputs,
    canNext,
    done,
    loop,
    loopKind,
    next,
    previous,
    reset,
    togglePlay,
    replayStep,
    answerInput,
    seek,
  } = useExecutionSession(code, editing, helpOpen);
  function chooseExample(id: string) {
    const selected = examples.find((e) => e.id === id);
    if (!selected) return;
    setExampleId(id);
    setCode(selected.code);
    setDraft(selected.code);
    setEditing(false);
    reset();
  }
  function applyCode() {
    setCode(draft);
    setExampleId(examples.find((e) => e.code === draft)?.id ?? "custom");
    setEditing(false);
    reset();
  }
  function openGuide() {
    setPlaying(false);
    setHelpOpen(true);
  }
  return (
    <MotionConfig reducedMotion="user">
      <JourneyContext.Provider value={journey}>
        <div className="app-shell">
          <header className="app-header">
            <Link className="brand" href="/" aria-label="Underhood home">
              <span className="brand-symbol">
                <Command size={21} strokeWidth={2} />
              </span>
              <span>
                underhood<span className="brand-period">.</span>
              </span>
              <span className="brand-badge">JS</span>
            </Link>
            <div className="header-divider" />
            <span className="header-caption">JavaScript, made visible.</span>
            <div className="example-picker">
              <label htmlFor="example-select">Explore an example</label>
              <div className="select-wrapper">
                <Code2 size={16} />
                <select
                  id="example-select"
                  aria-label="Choose example"
                  value={exampleId}
                  onChange={(e) => chooseExample(e.target.value)}
                >
                  {exampleId === "custom" && (
                    <option value="custom">Custom code</option>
                  )}
                  {examples.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </div>
            </div>
            <nav className="header-nav" aria-label="Application">
              <span className="active-nav">
                <Code2 size={15} /> Playground
              </span>
              <button className="nav-button" onClick={openGuide}>
                <BookOpen size={15} /> How it works
              </button>
              <span className="version-tag">
                MVP <span>0.3</span>
              </span>
            </nav>
          </header>
          <main aria-label="JavaScript execution playground">
            <div
              className={`playground ${editing ? "is-editing" : ""}`}
              data-flow-surface
              data-focus-path={
                focusPath && journey.transfers.length > 0 && !editing
              }
              data-journey-tone={journey.transfers[journey.active]?.tone}
            >
              <div
                className="source-workspace"
                data-active={
                  journey.transfers[journey.active]?.fromArea === "code" ||
                  journey.transfers[journey.active]?.toArea === "code"
                }
              >
                <CodePanel
                  code={code}
                  draft={draft}
                  filename={
                    example?.filename ??
                    (/\b(number|string|boolean)\b/.test(code)
                      ? "playground.ts"
                      : "playground.js")
                  }
                  editing={editing}
                  event={event}
                  speed={speed}
                  errorLine={trace.error?.line}
                  onEdit={() => {
                    setDraft(code);
                    setEditing(true);
                    setPlaying(false);
                  }}
                  onDraft={setDraft}
                  onApply={applyCode}
                  onCancel={() => setEditing(false)}
                />
              </div>
              <div className="runtime-workspace">
                <div className="transport-controls">
                  <div className="playground-toolbar">
                    <Controls
                      playing={playing}
                      canNext={canNext}
                      canPrevious={index >= 0}
                      speed={speed}
                      onPlay={togglePlay}
                      onNext={next}
                      onPrevious={previous}
                      onReset={reset}
                      onSpeed={setSpeed}
                      disabled={!!trace.error || editing}
                      done={done}
                      waitingForInput={
                        !!pendingInput && journey.settled && !playing
                      }
                    />
                    <div className="execution-status">
                      <span
                        className={`status-dot ${playing ? "is-playing" : event?.type === "complete" ? "is-complete" : ""}`}
                      />
                      <span>
                        {editing
                          ? "Editing code"
                          : trace.error
                            ? "Check your code"
                            : pendingInput
                              ? "Waiting for input"
                              : playing
                                ? "Running"
                                : event?.type === "complete"
                                  ? "Complete"
                                  : index >= 0
                                    ? "Paused"
                                    : "Ready when you are"}
                      </span>
                      <span className="step-counter">
                        <b>{String(index + 1).padStart(2, "0")}</b> /{" "}
                        {String(trace.steps.length).padStart(2, "0")}
                        {trace.pendingInput ? "+" : ""}
                      </span>
                    </div>
                  </div>
                  <TransferDock
                    event={editing ? undefined : event}
                    focus={focusPath}
                    onFocus={() => setFocusPath((p) => !p)}
                    onReplay={replayStep}
                  />
                </div>
                {trace.error && (
                  <div className="error-banner" role="alert">
                    <AlertCircle size={18} />
                    <div>
                      <b>
                        {trace.error.line ? `Line ${trace.error.line}: ` : ""}
                        Cannot visualize this program
                      </b>
                      <p>{trace.error.message}</p>
                    </div>
                    <button
                      className="button"
                      onClick={() => {
                        setDraft(code);
                        setEditing(true);
                        setPlaying(false);
                      }}
                    >
                      Edit code
                    </button>
                  </div>
                )}
                {hasInput && (
                  <InputPanel
                    entries={state.inputs}
                    pending={pendingInput}
                    hasRecorded={hasRecordedInputs}
                    editing={editing}
                    onAnswer={answerInput}
                    onClear={reset}
                  />
                )}
                <ExecutionCanvas
                  state={state}
                  event={event}
                  loop={loop}
                  loopKind={loopKind}
                  speed={speed}
                  focus={focusPath && !editing}
                />
                <CurrentStep event={event} index={index} />
                <ExecutionTimeline
                  trace={trace}
                  index={index}
                  disabled={editing || !!trace.error}
                  onSeek={seek}
                />
              </div>
              {!editing && <MovingValue key={`${revision}-${index}`} />}
            </div>
            <div className="workspace-bottom">
              <div className="value-legend">
                <span>Follow the color</span>
                <span>
                  <i className="legend-swatch violet-swatch" /> Store
                </span>
                <span>
                  <i className="legend-swatch blue-swatch" /> Read & evaluate
                </span>
                <span>
                  <i className="legend-swatch amber-swatch" /> Update & return
                </span>
                <span>
                  <i className="legend-swatch green-swatch" /> Output
                </span>
              </div>
              <button className="shortcut-button" onClick={openGuide}>
                <Keyboard size={15} /> Keyboard shortcuts
              </button>
            </div>
            <div className="learning-note">
              <span className="learning-note-icon">
                <Play size={14} />
              </span>
              <p>
                <b>Small steps. Big understanding.</b> Try changing a value in
                the editor, then watch the story change.
              </p>
              <button
                onClick={() => {
                  setDraft(code);
                  setEditing(true);
                  setPlaying(false);
                }}
              >
                Make it yours <ArrowRight size={14} />
              </button>
            </div>
          </main>
          <footer className="app-footer">
            <span>
              <span className="footer-brand">underhood.</span> Built for the
              curious.
            </span>
            <span>
              <Check size={12} /> Runs locally in your browser{" "}
              <span className="footer-separator">/</span> JavaScript +
              TypeScript
            </span>
          </footer>
          <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        </div>
      </JourneyContext.Provider>
    </MotionConfig>
  );
}
