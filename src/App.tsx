"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MotionConfig } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Code2,
  ChevronDown,
  Keyboard,
  Link as LinkIcon,
  MoreHorizontal,
  RotateCcw,
} from "lucide-react";
import { describeChanges } from "./trace/changes";
import { describeEvent, plain } from "./trace/describeEvent";
import { traceTable } from "./trace/traceTable";
import { encodeProgram, modeFromHash, programFromHash } from "./share";
import { ComponentsPanel } from "./visualization/ComponentsPanel";
import { BrowserPanel } from "./visualization/BrowserPanel";
import { DomPanel } from "./visualization/DomPanel";
import { initialState } from "./trace/events";
import { examples } from "./examples/examples";
import { JourneyContext } from "./animation/useJourney";
import { TransferDock } from "./visualization/TransferDock";
import { Controls } from "./components/Controls";
import { Menu } from "./components/Menu";
import { CurrentStep } from "./components/CurrentStep";
import { HelpDialog } from "./components/HelpDialog";
import { PromptDialog } from "./components/PromptDialog";
import { PredictDialog } from "./components/PredictDialog";
import { ExplainDialog } from "./components/ExplainDialog";
import { explainValue } from "./trace/explain";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { CodePanel } from "./visualization/CodePanel";
import { MovingValue } from "./visualization/MovingValue";
import { ReferenceArrows } from "./visualization/ReferenceArrows";
import { HeapPanel } from "./visualization/HeapPanel";
import { EventLoopPanel } from "./visualization/EventLoopPanel";
import { StepsPanel } from "./visualization/StepsPanel";
import { TraceTablePanel } from "./visualization/TraceTablePanel";
import { InputPanel } from "./visualization/InputPanel";
import {
  INTERACTION_LIMIT,
  useExecutionSession,
} from "./hooks/useExecutionSession";
import { ExecutionCanvas } from "./visualization/ExecutionCanvas";
import { citedBy } from "./trace/cited";
import { ExecutionTimeline } from "./components/ExecutionTimeline";

// The app opens on the idea people find hardest: one box, two names.
const startingExample = examples.find((e) => e.id === "reference")!;
function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
type Mode = "js" | "react";
const modeOf = (e: (typeof examples)[number]): Mode =>
  "mode" in e ? e.mode : "js";
export default function App() {
  // Two modes, never mixed: each has its parser, its examples and its cards.
  const [mode, setMode] = useState<Mode>("js");
  const listed = examples.filter((e) => modeOf(e) === mode);
  const [exampleId, setExampleId] = useState<string>(startingExample.id);
  const [code, setCode] = useState<string>(startingExample.code);
  const [draft, setDraft] = useState<string>(startingExample.code);
  const [editing, setEditing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [explaining, setExplaining] = useState<string>();
  const [shared, setShared] = useState<"copied" | "in-address-bar">();
  const [breakpoints, setBreakpoints] = useState<ReadonlySet<number>>(
    new Set(),
  );
  const [focusPath, setFocusPath] = useState(true);
  // React mode: Step goes from what React does to what React does next; the
  // JavaScript in between is one click away.
  const [reactSteps, setReactSteps] = useState(true);
  // A prompt the learner chose to answer later, from the Program input card.
  const [postponedPrompt, setPostponedPrompt] = useState<string>();
  const example = examples.find((e) => e.id === exampleId);
  const {
    trace,
    blocked,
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
    skipped,
    next,
    previous,
    reset,
    togglePlay,
    replayStep,
    runToBreakpoint,
    canRunToBreakpoint,
    nextLine,
    canNextLine,
    prediction,
    predictionKey,
    answerPrediction,
    score,
    answerInput,
    seek,
    interact,
    waitingForClick,
    interactionLimitReached,
  } = useExecutionSession(
    code,
    editing,
    helpOpen || shortcutsOpen,
    breakpoints,
    predicting,
    mode,
    reactSteps,
  );
  // What the step's words name stays readable when Focus path fades the rest.
  const cited = useMemo(() => citedBy(event, state), [event, state]);
  // One pass over the whole run; stepping only changes how much of it shows.
  const table = useMemo(
    () => (mode === "js" ? traceTable(trace.steps) : undefined),
    [mode, trace.steps],
  );
  // A shared link carries its program in the fragment, which never leaves the
  // browser. The server renders without it; the client then sees the real one.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );
  const [appliedHash, setAppliedHash] = useState("");
  if (hash !== appliedHash) {
    setAppliedHash(hash);
    const program = programFromHash(hash);
    const linked = modeFromHash(hash);
    if (linked && linked !== mode) setMode(linked);
    if (program !== undefined && program !== code) {
      setCode(program);
      setDraft(program);
      setExampleId(examples.find((e) => e.code === program)?.id ?? "custom");
      setBreakpoints(new Set());
      reset();
    }
  }
  async function shareProgram() {
    const url = `${window.location.origin}${window.location.pathname}#${mode === "react" ? "react" : "code"}=${encodeProgram(code)}`;
    window.history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      setShared("copied");
    } catch {
      // No clipboard permission: the link is in the address bar all the same.
      setShared("in-address-bar");
    }
    window.setTimeout(() => setShared(undefined), 2400);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.key !== "?" ||
        target.closest("input, textarea, select, [data-owns-keys]") ||
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        )
      )
        return;
      e.preventDefault();
      setShortcutsOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Postponing lasts only while that prompt is waiting: reset, stepping back
  // or a new run must bring the dialog back.
  if (!pendingInput && postponedPrompt) setPostponedPrompt(undefined);
  function chooseMode(next: Mode) {
    if (next === mode) return;
    const first =
      next === "js"
        ? startingExample
        : examples.find((e) => modeOf(e) === next)!;
    setMode(next);
    setExampleId(first.id);
    setCode(first.code);
    setDraft(first.code);
    setEditing(false);
    setBreakpoints(new Set());
    window.history.replaceState(null, "", window.location.pathname);
    reset();
  }
  function chooseExample(id: string) {
    const selected = examples.find((e) => e.id === id);
    if (!selected) return;
    setExampleId(id);
    setCode(selected.code);
    setDraft(selected.code);
    setEditing(false);
    setBreakpoints(new Set());
    reset();
  }
  function toggleBreakpoint(line: number) {
    setBreakpoints((current) => {
      const next = new Set(current);
      if (!next.delete(line)) next.add(line);
      return next;
    });
  }
  function applyCode() {
    setCode(draft);
    setExampleId(examples.find((e) => e.code === draft)?.id ?? "custom");
    // Line numbers mean something else in new code.
    if (draft !== code) setBreakpoints(new Set());
    setEditing(false);
    reset();
  }
  function startEditing() {
    setDraft(code);
    setEditing(true);
    setPlaying(false);
  }
  function openGuide() {
    setPlaying(false);
    setHelpOpen(true);
  }
  function openShortcuts() {
    setPlaying(false);
    setShortcutsOpen(true);
  }
  const shareLabel =
    shared === "copied"
      ? "Link copied"
      : shared === "in-address-bar"
        ? "Link is in the address bar"
        : "Share";
  return (
    <MotionConfig reducedMotion="user">
      <JourneyContext.Provider value={journey}>
        <div className="app-shell">
          {/* Twenty-odd controls stand between the top of the page and the
            cards; a keyboard user can go straight to them. */}
          <a
            className="skip-link"
            href="#cards"
            onClick={(e) => {
              e.preventDefault();
              document
                .querySelector<HTMLElement>(
                  '[data-execution-canvas] .react-flow__node:has([data-card="code"])',
                )
                ?.focus();
            }}
          >
            Skip to the cards
          </a>
          <header className="app-header">
            <Link className="brand" href="/" aria-label="Underhood home">
              <Image
                className="brand-symbol"
                src="/brand/underhood.svg"
                width={32}
                height={32}
                alt=""
                unoptimized
              />
              <span>
                underhood<span className="brand-period">.</span>
              </span>
            </Link>
            <div className="mode-switch" role="group" aria-label="Mode">
              {(
                [
                  ["js", "JS · TS"],
                  ["react", "React"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => chooseMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <Menu
              className="example-menu"
              label="Explore an example"
              showLabel={false}
              value={exampleId}
              icon={<Code2 size={16} />}
              options={[
                ...(exampleId === "custom"
                  ? [{ value: "custom", label: "Custom code" }]
                  : []),
                ...listed.map((e) => ({
                  value: e.id as string,
                  label: e.name,
                  hint: e.concept,
                })),
              ]}
              onChange={chooseExample}
            />
            {/* Starting over belongs with the program, away from the steps. */}
            <button
              type="button"
              className="nav-button reset-run"
              onClick={reset}
              aria-label="Reset execution"
              title="Reset (R)"
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>
            <nav className="header-nav" aria-label="Application">
              <button
                className="nav-button"
                onClick={shareProgram}
                title="Copy a link that opens this exact program"
              >
                <LinkIcon size={15} />{" "}
                <span aria-live="polite">{shareLabel}</span>
              </button>
              <button className="nav-button" onClick={openGuide}>
                <BookOpen size={15} /> How it works
              </button>
              <button className="nav-button" onClick={openShortcuts}>
                <Keyboard size={15} /> Shortcuts
              </button>
            </nav>
            <details
              className="mobile-actions"
              data-owns-keys
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary aria-label="More actions" title="More actions">
                <MoreHorizontal size={19} />
              </summary>
              <nav aria-label="Application actions">
                <button type="button" onClick={shareProgram}>
                  <LinkIcon size={16} />
                  <span aria-live="polite">{shareLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    const details = e.currentTarget.closest("details")!;
                    details.open = false;
                    details.querySelector("summary")?.focus();
                    openGuide();
                  }}
                >
                  <BookOpen size={16} /> How it works
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    const details = e.currentTarget.closest("details")!;
                    details.open = false;
                    details.querySelector("summary")?.focus();
                    openShortcuts();
                  }}
                >
                  <Keyboard size={16} /> Shortcuts
                </button>
              </nav>
            </details>
          </header>
          <main
            className="workspace runtime-workspace"
            aria-label="JavaScript execution playground"
            data-flow-surface
            data-editing={editing}
            data-focus-path={
              focusPath && journey.transfers.length > 0 && !editing
            }
            data-journey-tone={journey.transfers[journey.active]?.tone}
          >
            <h1 className="visually-hidden">
              Underhood: JavaScript, made visible
            </h1>
            <div className="hud hud-top">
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
                    onRunToBreakpoint={runToBreakpoint}
                    canRunToBreakpoint={canRunToBreakpoint}
                    onNextLine={nextLine}
                    canNextLine={canNextLine}
                    predicting={predicting}
                    onPredict={() => setPredicting((on) => !on)}
                    score={score}
                    onSpeed={setSpeed}
                    reactSteps={mode === "react" ? reactSteps : undefined}
                    onReactSteps={() => setReactSteps((on) => !on)}
                    disabled={blocked || editing}
                    done={done}
                    waitingForInput={
                      !!pendingInput && journey.settled && !playing
                    }
                  />
                  <div className="execution-status">
                    <span
                      className={`status-dot ${playing ? "is-playing" : event?.type === "complete" ? "is-complete" : event?.type === "error" ? "is-error" : ""}`}
                    />
                    <span>
                      {editing
                        ? "Editing code"
                        : blocked
                          ? "Check your code"
                          : event?.type === "error"
                            ? "Stopped with an error"
                            : interactionLimitReached
                              ? "Interaction limit reached"
                              : event?.type === "wait-interaction"
                                ? "Your turn, in the Browser"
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
              {/* A program that cannot run says so at once. One that fails on
                its own says so when the learner reaches the failure. */}
              {trace.error && (blocked || event?.type === "error") && (
                <div className="error-banner" role="alert">
                  <AlertCircle size={18} />
                  <div>
                    <b>
                      {trace.error.line ? `Line ${trace.error.line}: ` : ""}
                      {blocked
                        ? "Cannot visualize this program"
                        : "The program stopped with an error"}
                    </b>
                    <p>{trace.error.message}</p>
                  </div>
                  <button className="button" onClick={startEditing}>
                    Edit code
                  </button>
                </div>
              )}
              {interactionLimitReached && (
                <div className="session-notice" role="status">
                  <span>
                    {INTERACTION_LIMIT} interactions recorded. Reset to start a
                    new run, or explore earlier steps.
                  </span>
                  <button type="button" className="button" onClick={reset}>
                    Start a new run
                  </button>
                </div>
              )}
            </div>
            <ExecutionCanvas
              state={state}
              event={event}
              cited={cited}
              loop={loop}
              loopKind={loopKind}
              speed={speed}
              focus={focusPath && !editing}
              editing={editing}
              onExplain={(id) => {
                setPlaying(false);
                setExplaining(id);
              }}
              awaitingInput={!!pendingInput}
              inputPanel={
                hasInput ? (
                  <InputPanel
                    entries={state.inputs}
                    pending={pendingInput}
                    hasRecorded={hasRecordedInputs}
                    editing={editing}
                    onAnswer={answerInput}
                    onClear={reset}
                  />
                ) : undefined
              }
              stepsPanel={
                <StepsPanel steps={trace.steps} index={index} onSeek={seek} />
              }
              tablePanel={
                table ? (
                  <TraceTablePanel table={table} index={index} onSeek={seek} />
                ) : undefined
              }
              componentsPanel={
                mode === "react" ? (
                  <ComponentsPanel
                    tree={state.react?.tree ?? []}
                    round={state.react?.round ?? 0}
                    heap={state.heap}
                  />
                ) : undefined
              }
              browserPanel={
                mode === "react" ? (
                  <BrowserPanel
                    dom={state.react?.dom ?? []}
                    focused={state.react?.focused}
                    waiting={waitingForClick && journey.settled}
                    interactionLimitReached={interactionLimitReached}
                    onInteract={interact}
                  />
                ) : undefined
              }
              domPanel={
                mode === "react" ? (
                  <DomPanel
                    dom={state.react?.dom ?? []}
                    touched={state.react?.touched ?? { nodes: [], removed: [] }}
                    refs={state.react?.refs ?? []}
                    focused={state.react?.focused}
                  />
                ) : undefined
              }
              loopPanel={
                trace.steps.some(
                  (s) =>
                    s.state.clock.timers.length ||
                    s.state.clock.microtasks.length,
                ) ? (
                  <EventLoopPanel clock={state.clock} />
                ) : undefined
              }
              heapPanel={
                trace.steps.some((s) => s.state.heap.length > 0) ? (
                  <HeapPanel heap={state.heap} cited={cited.refs} />
                ) : undefined
              }
              codePanel={
                <CodePanel
                  code={code}
                  draft={draft}
                  filename={
                    example?.filename ??
                    (mode === "react"
                      ? "playground.jsx"
                      : /\b(number|string|boolean)\b/.test(code)
                        ? "playground.ts"
                        : "playground.js")
                  }
                  editing={editing}
                  event={event}
                  speed={speed}
                  errorLine={
                    blocked || event?.type === "error"
                      ? trace.error?.line
                      : undefined
                  }
                  breakpoints={breakpoints}
                  steps={trace.steps}
                  index={index}
                  onToggleBreakpoint={toggleBreakpoint}
                  onEdit={startEditing}
                  onDraft={setDraft}
                  onApply={applyCode}
                  onCancel={() => setEditing(false)}
                />
              }
            />
            <div className="hud hud-bottom" data-expanded={detailsOpen}>
              <span
                id="compact-step-summary"
                className="visually-hidden mobile-step-status"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {interactionLimitReached
                  ? "Interaction limit reached"
                  : plain(describeEvent(event).title)}
              </span>
              <button
                type="button"
                className="step-details-toggle"
                aria-label={
                  detailsOpen ? "Hide step details" : "Show step details"
                }
                aria-expanded={detailsOpen}
                aria-controls="execution-details"
                aria-describedby="compact-step-summary"
                onClick={() => setDetailsOpen((open) => !open)}
              >
                <span>
                  {interactionLimitReached
                    ? "Interaction limit reached"
                    : plain(describeEvent(event).title)}
                </span>
                <ChevronDown size={17} />
              </button>
              <div className="execution-details" id="execution-details">
                <CurrentStep
                  event={event}
                  source={
                    event?.line ? code.split("\n")[event.line - 1] : undefined
                  }
                  interactionLimitReached={interactionLimitReached}
                  skipped={skipped?.count}
                  onShowSkipped={() => {
                    if (!skipped) return;
                    setReactSteps(false);
                    seek(skipped.from);
                  }}
                  changes={describeChanges(
                    trace.steps[index - 1]?.state ?? initialState,
                    state,
                  )}
                />
                <ExecutionTimeline
                  trace={trace}
                  index={index}
                  disabled={editing || blocked}
                  onSeek={seek}
                />
              </div>
            </div>
            {!editing && <ReferenceArrows revision={`${revision}-${index}`} />}
            {!editing && (
              <MovingValue
                key={`${revision}-${index}`}
                step={
                  event && {
                    name: describeEvent(event).label,
                    line: event.line
                      ? code.split("\n")[event.line - 1]?.trim()
                      : undefined,
                  }
                }
              />
            )}
          </main>
          <HelpDialog
            open={helpOpen}
            onClose={() => setHelpOpen(false)}
            mode={mode}
          />
          <ShortcutsDialog
            open={shortcutsOpen}
            onClose={() => setShortcutsOpen(false)}
          />
          <ExplainDialog
            subject={state.contexts
              .flatMap((c) => c.variables)
              .find((v) => v.id === explaining)}
            steps={trace.steps}
            chain={
              explaining ? explainValue(trace.steps, index, explaining) : []
            }
            onSeek={seek}
            onClose={() => setExplaining(undefined)}
          />
          <PredictDialog
            prediction={
              editing || helpOpen || shortcutsOpen ? undefined : prediction
            }
            stepKey={predictionKey}
            onDone={answerPrediction}
          />
          <PromptDialog
            request={pendingInput}
            open={
              !!pendingInput &&
              journey.settled &&
              !editing &&
              !helpOpen &&
              !shortcutsOpen &&
              postponedPrompt !== pendingInput.id
            }
            onAnswer={answerInput}
            onDismiss={() => setPostponedPrompt(pendingInput?.id)}
          />
        </div>
      </JourneyContext.Provider>
    </MotionConfig>
  );
}
