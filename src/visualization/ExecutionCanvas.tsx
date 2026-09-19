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
import { Focus, Maximize, Minus, Plus, RotateCcw, Move } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import type { ExecutionEvent, LoopKind, RuntimeState } from "../trace/events";
import {
  CARD_WIDTH,
  CODE_WIDTH,
  INPUT_HEIGHT,
  layoutFor,
  layouts,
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
  /** Present only for programs that call prompt(). */
  inputPanel?: ReactNode;
  awaitingInput: boolean;
  editing: boolean;
  legend?: ReactNode;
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
const notifyLayout = () =>
  window.dispatchEvent(new Event("underhood:canvas-layout"));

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
  const dimmed = p.focus && !!transfer && !source && !destination;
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
      ) : data.area === "input" ? (
        p.inputPanel
      ) : data.area === "memory" ? (
        <MemoryPanel state={p.state} event={p.event} speed={p.speed} />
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
  legend,
}: {
  resetLayout: () => void;
  legend?: ReactNode;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow<CardNode>();
  const { zoom } = useViewport();
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const active = [transfer?.fromArea, transfer?.toArea].filter(
    (area): area is CardArea => !!area && area in positions,
  );
  const duration = journey.reduced ? 0 : 180;
  return (
    <div className="canvas-tools" aria-label="Canvas controls">
      <div className="canvas-instructions">
        <Move size={13} />
        <span>
          Scroll to zoom. Drag the background to pan, cards by their title.
        </span>
      </div>
      {legend}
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
          onClick={() => fitView({ padding: 0.12, maxZoom: 1, duration })}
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
  const { fitView } = useReactFlow<CardNode>();
  const canvas = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<LayoutKind>("grid");
  const hasInput = useRef(false);
  const showInput = !!p.inputPanel;
  const value = useMemo(() => p, [p]);
  function arrange() {
    const box = canvas.current?.getBoundingClientRect();
    const kind = box
      ? layoutFor(box.width, box.height, hasInput.current)
      : "grid";
    setLayout(kind);
    setNodes((nodes) =>
      nodes.map((n) => ({
        ...n,
        position: layouts[kind].positions[n.data.area],
      })),
    );
    requestAnimationFrame(() => {
      fitView({ padding: 0.12, maxZoom: 1 });
      notifyLayout();
    });
  }
  // Arrange from the measured canvas on mount, and again whenever the input
  // card joins or leaves the scene.
  const arrangeLatest = useRef(arrange);
  useEffect(() => {
    hasInput.current = showInput;
    arrangeLatest.current();
  }, [showInput]);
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
  const shown = useMemo(
    () =>
      nodes.map((n) =>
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
            : n,
      ),
    [nodes, p.editing, showInput, layout],
  );
  return (
    <SceneContext.Provider value={value}>
      <CanvasTools resetLayout={arrange} legend={p.legend} />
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
          fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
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
