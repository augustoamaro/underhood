"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Background,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useViewport,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  Focus,
  ListChecks,
  LocateFixed,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useJourney } from "../animation/useJourney";
import type { ExecutionEvent, LoopKind, RuntimeState } from "../trace/events";
import {
  CARD_WIDTH,
  CODE_WIDTH,
  INPUT_HEIGHT,
  STEPS_HEIGHT,
  arranged,
  layoutFor,
  layouts,
  notifyLayout,
  settle,
  type CardArea,
  type LayoutKind,
} from "../animation/canvasLayout";
import { MemoryPanel } from "./MemoryPanel";
import { ExecutionFlow } from "./ExecutionFlow";
import { CallStack } from "./CallStack";
import { ConsolePanel } from "./ConsolePanel";

type CardNode = Node<{ area: CardArea }, "runtime">;
type Props = {
  state: RuntimeState;
  event?: ExecutionEvent;
  loop?: ExecutionEvent;
  loopKind?: LoopKind;
  speed: number;
  focus: boolean;
  /** Source editor, rendered as a canvas card so it pans and zooms too. */
  codePanel: ReactNode;
  /** The run so far, in words. */
  stepsPanel: ReactNode;
  /** Ask where a variable's value came from. */
  onExplain: (variableId: string) => void;
  /** Present only for programs that call prompt(). */
  inputPanel?: ReactNode;
  /** Present only for programs that create arrays or objects. */
  heapPanel?: ReactNode;
  loopPanel?: ReactNode;
  /** React mode only. */
  componentsPanel?: ReactNode;
  browserPanel?: ReactNode;
  awaitingInput: boolean;
  editing: boolean;
};
const SceneContext = createContext<Props | null>(null);
const positions = layouts.grid.positions;
const CODE_EDITING_WIDTH = 640;
const initialNodes: CardNode[] = (Object.keys(positions) as CardArea[]).map(
  (area) => ({
    id: area,
    type: "runtime",
    position: positions[area],
    data: { area },
    dragHandle: ".panel-heading",
    style: { width: area === "code" ? CODE_WIDTH : CARD_WIDTH },
    deletable: false,
  }),
);
/** Top padding clears the floating tools and a card's Origin / Destination tag. */
/** Narrower than this, one card is legible at a time. */
const NARROW = 720;
/** Framing a single card on a phone: tight at the sides, but the top still
    clears the floating tools and the card's Origin / Destination tag. */
const ONE_CARD = {
  top: "84px",
  right: "12px",
  bottom: "12px",
  left: "12px",
} as const;
const FIT = {
  padding: { top: "84px", right: "32px", bottom: "32px", left: "32px" },
  maxZoom: 1,
} as const;

/** The wheel zooms the canvas, except over card content that can scroll. */
function useScrollBeforeZoom() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = ref.current;
    if (!card) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // Pinch gestures always zoom.
      for (
        let node = e.target as HTMLElement | null;
        node && node !== card;
        node = node.parentElement
      ) {
        const overflow = getComputedStyle(node).overflowY;
        if (
          node.tagName === "TEXTAREA" ||
          ((overflow === "auto" || overflow === "scroll") &&
            node.scrollHeight > node.clientHeight + 1)
        ) {
          e.stopPropagation();
          return;
        }
      }
    };
    card.addEventListener("wheel", onWheel, { passive: true });
    return () => card.removeEventListener("wheel", onWheel);
  }, []);
  return ref;
}

function RuntimeCard({ data }: NodeProps<CardNode>) {
  const p = useContext(SceneContext)!;
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const source = transfer?.fromArea === data.area;
  const destination = transfer?.toArea === data.area;
  // The steps card is a record, never part of a journey: it stays readable.
  const dimmed =
    p.focus && !!transfer && !source && !destination && data.area !== "steps";
  const ref = useScrollBeforeZoom();
  return (
    <div
      ref={ref}
      className={`runtime-card tone-${transfer?.tone ?? "blue"} ${dimmed ? "card-dimmed" : ""} ${source || destination ? "card-engaged" : ""}`}
      data-card={data.area}
      data-active={source || destination}
    >
      {(source || destination) && (
        <div className="card-role">
          {source && destination
            ? "Origin & destination"
            : source
              ? "Origin"
              : "Destination"}
        </div>
      )}
      {data.area === "code" ? (
        p.codePanel
      ) : data.area === "steps" ? (
        p.stepsPanel
      ) : data.area === "input" ? (
        p.inputPanel
      ) : data.area === "heap" ? (
        p.heapPanel
      ) : data.area === "loop" ? (
        p.loopPanel
      ) : data.area === "components" ? (
        p.componentsPanel
      ) : data.area === "browser" ? (
        p.browserPanel
      ) : data.area === "memory" ? (
        <MemoryPanel
          state={p.state}
          event={p.event}
          speed={p.speed}
          onExplain={p.onExplain}
        />
      ) : data.area === "evaluation" ? (
        <ExecutionFlow
          event={p.event}
          loop={p.loop}
          loopKind={p.loopKind}
          speed={p.speed}
        />
      ) : data.area === "stack" ? (
        <CallStack frames={p.state.stack} speed={p.speed} />
      ) : (
        <ConsolePanel entries={p.state.console} speed={p.speed} />
      )}
    </div>
  );
}
const nodeTypes = { runtime: RuntimeCard };

function CanvasTools({
  resetLayout,
  follow,
  onFollow,
  steps,
  onSteps,
}: {
  resetLayout: () => void;
  follow: boolean;
  onFollow: () => void;
  steps: boolean;
  onSteps: () => void;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow<CardNode>();
  const { zoom } = useViewport();
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const active = [transfer?.fromArea, transfer?.toArea].filter(
    // Every area a value can travel to is a card; the steps card is not one.
    (area): area is Exclude<CardArea, "steps"> => !!area && area in positions,
  );
  const duration = journey.reduced ? 0 : 180;
  return (
    <div className="canvas-tools" aria-label="Canvas controls">
      <div className="canvas-actions">
        <button
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => zoomOut({ duration })}
        >
          <Minus size={15} />
        </button>
        <span className="canvas-zoom">{Math.round(zoom * 100)}%</span>
        <button
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => zoomIn({ duration })}
        >
          <Plus size={15} />
        </button>
        <span className="canvas-tools-divider" />
        <button
          aria-label="Fit all cards"
          title="Fit all cards"
          onClick={() => fitView({ ...FIT, duration })}
        >
          <Maximize size={15} />
        </button>
        <button
          aria-label="Focus active cards"
          title="Focus origin and destination"
          disabled={!active.length}
          onClick={() =>
            fitView({
              nodes: active.map((id) => ({ id })),
              padding: 0.22,
              maxZoom: 1.1,
              duration,
            })
          }
        >
          <Focus size={15} />
        </button>
        <button
          aria-label="Steps card"
          aria-pressed={steps}
          title="List the steps so far, in words"
          onClick={onSteps}
        >
          <ListChecks size={15} />
        </button>
        <button
          aria-label="Follow the value"
          aria-pressed={follow}
          title="Keep the camera on the value as it travels"
          onClick={onFollow}
        >
          <LocateFixed size={15} />
        </button>
        <button
          aria-label="Reset card positions"
          title="Reset card positions"
          onClick={resetLayout}
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  );
}
function CanvasScene(p: Props) {
  const [nodes, setNodes, onNodesChange] =
    useNodesState<CardNode>(initialNodes);
  const { fitView, setViewport } = useReactFlow<CardNode>();
  const canvas = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<LayoutKind>("grid");
  const hasInput = useRef(false);
  const showInput = !!p.inputPanel;
  const showHeap = !!p.heapPanel;
  const showLoop = !!p.loopPanel;
  const showReact = !!p.browserPanel;
  // One more column makes every card smaller, so the steps card is on by
  // default only where there is room to spare.
  const [stepsChoice, setStepsChoice] = useState<boolean>();
  const [roomy, setRoomy] = useState(false);
  const showSteps = stepsChoice ?? roomy;
  const hasSteps = useRef(false);
  const hasHeap = useRef(false);
  const hasLoop = useRef(false);
  const hasReact = useRef(false);
  const value = useMemo(() => p, [p]);
  function arrange() {
    const box = canvas.current?.getBoundingClientRect();
    const kind = box
      ? layoutFor(
          box.width,
          box.height,
          hasInput.current,
          hasHeap.current,
          hasSteps.current,
        )
      : "grid";
    setLayout(kind);
    setNodes((nodes) =>
      nodes.map((n) => ({
        ...n,
        position: arranged(
          kind,
          hasHeap.current,
          hasSteps.current,
          hasLoop.current,
          hasReact.current,
        ).positions[n.data.area],
      })),
    );
    requestAnimationFrame(() => {
      // On a phone the whole scene is too small to read, so it opens on the
      // code, the first thing to read: as wide as the screen, its top just
      // below the floating tools, the empty foot of the card left below. From
      // the first step the camera follows the value; "Fit all cards" still
      // shows everything.
      if (box && box.width < NARROW) {
        const at = arranged(
          kind,
          hasHeap.current,
          hasSteps.current,
          hasLoop.current,
          hasReact.current,
        ).positions.code;
        const zoom = Math.min(1, (box.width - 24) / CODE_WIDTH);
        // A fit waits until the cards are measured, and so does React Flow's
        // own first fit; the width-fitted view goes in after both.
        void fitView({ nodes: [{ id: "code" }], padding: ONE_CARD }).then(() =>
          setViewport({ x: 12 - at.x * zoom, y: 84 - at.y * zoom, zoom }),
        );
      } else fitView(FIT);
      notifyLayout();
    });
  }
  // Arrange from the measured canvas on mount, and again whenever the input
  // card joins or leaves the scene.
  const arrangeLatest = useRef(arrange);
  useEffect(() => {
    hasInput.current = showInput;
    hasHeap.current = showHeap;
    hasLoop.current = showLoop;
    hasReact.current = showReact;
    hasSteps.current = showSteps;
    arrangeLatest.current();
  }, [showInput, showHeap, showSteps, showLoop, showReact]);
  // Following: on a phone only one card is legible at a time, so the camera
  // frames the origin and then travels with the value to its destination. It
  // is on by default only where the whole scene cannot be read at once.
  const journey = useJourney();
  const [followChoice, setFollowChoice] = useState<boolean>();
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < NARROW);
      setRoomy(entry.contentRect.width >= 1900);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const follow = followChoice ?? narrow;
  const transfer = journey.transfers[journey.active];
  const leaving = journey.phase === "source";
  const target = transfer
    ? leaving
      ? transfer.fromArea
      : transfer.toArea
    : undefined;
  useEffect(() => {
    if (!follow || !target) return;
    const ids = narrow
      ? [target]
      : [transfer!.fromArea, transfer!.toArea].filter(
          (area, i, all) => all.indexOf(area) === i,
        );
    fitView({
      nodes: ids.map((id) => ({ id })),
      padding: narrow ? ONE_CARD : 0.2,
      maxZoom: 1,
      // Slow enough to follow with the eyes: the camera eases out to the
      // origin, then glides with the value for the length of its trip.
      duration: journey.reduced ? 0 : (leaving ? 520 : 1100) / p.speed,
      interpolate: "smooth",
    });
    // The camera moves with the phase of the journey, not with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, narrow, target, journey.runKey, journey.active]);
  // A waiting prompt must never sit outside the view.
  useEffect(() => {
    if (!p.awaitingInput) return;
    const card = canvas.current?.querySelector('[data-card="input"]');
    const view = canvas.current?.getBoundingClientRect();
    const box = card?.getBoundingClientRect();
    if (
      view &&
      box &&
      (box.left < view.left ||
        box.top < view.top ||
        box.right > view.right ||
        box.bottom > view.bottom)
    )
      fitView({
        nodes: [{ id: "input" }, { id: "code" }],
        padding: 0.15,
        maxZoom: 1,
        duration: 180,
      });
  }, [p.awaitingInput, fitView]);
  // The editor needs room; while editing it may overlap its neighbours.
  const shown = useMemo(() => {
    const sized = nodes.map((n) =>
      n.id === "code"
        ? {
            ...n,
            zIndex: p.editing ? 10 : 0,
            style: {
              width: p.editing ? CODE_EDITING_WIDTH : CODE_WIDTH,
              height: layouts[layout].codeHeight,
            },
          }
        : n.id === "input"
          ? {
              ...n,
              hidden: !showInput,
              style: { width: CARD_WIDTH, height: INPUT_HEIGHT },
            }
          : n.id === "steps"
            ? {
                ...n,
                hidden: !showSteps,
                style: { width: CARD_WIDTH, height: STEPS_HEIGHT },
              }
            : n.id === "heap"
              ? { ...n, hidden: !showHeap }
              : n.id === "loop"
                ? { ...n, hidden: !showLoop }
                : n.id === "components" || n.id === "browser"
                  ? { ...n, hidden: !p.browserPanel }
                  : n,
    );
    // Cards grow with their content; whatever sits below makes room. While a
    // card is being dragged the layout stays still under the pointer.
    if (sized.some((n) => n.dragging)) return sized;
    const y = settle(
      sized
        .filter((n) => !n.hidden && n.measured?.height)
        .map((n) => ({
          id: n.id,
          ...n.position,
          width: n.measured!.width ?? CARD_WIDTH,
          height: n.measured!.height!,
        })),
    );
    return sized.map((n) =>
      y[n.id] === undefined || y[n.id] === n.position.y
        ? n
        : { ...n, position: { x: n.position.x, y: y[n.id] } },
    );
  }, [
    nodes,
    p.editing,
    p.browserPanel,
    showInput,
    showHeap,
    showSteps,
    showLoop,
    layout,
  ]);
  // Rails follow cards that were moved out of the way.
  const settled = shown.map((n) => n.position.y).join();
  useEffect(() => {
    const frame = requestAnimationFrame(notifyLayout);
    return () => cancelAnimationFrame(frame);
  }, [settled]);
  return (
    <SceneContext.Provider value={value}>
      <div
        ref={canvas}
        className="execution-canvas"
        data-execution-canvas
        aria-label="Execution canvas"
      >
        <ReactFlow<CardNode>
          nodes={shown}
          nodeTypes={nodeTypes}
          onNodesChange={(changes) => {
            onNodesChange(changes);
            notifyLayout();
          }}
          onMove={notifyLayout}
          onNodeDrag={notifyLayout}
          onNodeDragStop={notifyLayout}
          fitView
          fitViewOptions={FIT}
          minZoom={0.25}
          maxZoom={2.5}
          nodesConnectable={false}
          deleteKeyCode={null}
          colorMode="dark"
          panOnDrag
          zoomOnDoubleClick={false}
          zoomOnScroll
          zoomOnPinch
          selectionOnDrag={false}
          ariaLabelConfig={{
            "node.a11yDescription.default":
              "Drag a card by its title. Use arrow keys when focused to reposition it.",
          }}
        >
          <Background color="#343c4c" gap={22} size={1} />
        </ReactFlow>
        {/* Overlays, so the canvas keeps the whole height. */}
        <CanvasTools
          resetLayout={arrange}
          follow={follow}
          onFollow={() => setFollowChoice(!follow)}
          steps={showSteps}
          onSteps={() => setStepsChoice(!showSteps)}
        />
      </div>
    </SceneContext.Provider>
  );
}
export function ExecutionCanvas(p: Props) {
  return (
    <ReactFlowProvider>
      <CanvasScene {...p} />
    </ReactFlowProvider>
  );
}
