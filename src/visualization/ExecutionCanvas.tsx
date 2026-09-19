"use client";
import { createContext, useContext, useMemo } from "react";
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
import type { ExecutionEvent, RuntimeState } from "../trace/events";
import { MemoryPanel } from "./MemoryPanel";
import { ExecutionFlow } from "./ExecutionFlow";
import { CallStack } from "./CallStack";
import { ConsolePanel } from "./ConsolePanel";

type CardArea = "memory" | "evaluation" | "stack" | "console";
type CardNode = Node<{ area: CardArea }, "runtime">;
type Props = {
  state: RuntimeState;
  event?: ExecutionEvent;
  loop?: ExecutionEvent;
  loopKind?: "while" | "for";
  speed: number;
  focus: boolean;
};
const SceneContext = createContext<Props | null>(null);
const positions: Record<CardArea, { x: number; y: number }> = {
  memory: { x: 30, y: 35 },
  evaluation: { x: 475, y: 35 },
  stack: { x: 30, y: 495 },
  console: { x: 475, y: 495 },
};
const initialNodes: CardNode[] = (Object.keys(positions) as CardArea[]).map(
  (area) => ({
    id: area,
    type: "runtime",
    position: positions[area],
    data: { area },
    dragHandle: ".panel-heading",
    style: { width: 385 },
    deletable: false,
  }),
);
const notifyLayout = () =>
  window.dispatchEvent(new Event("underhood:canvas-layout"));

function RuntimeCard({ data }: NodeProps<CardNode>) {
  const p = useContext(SceneContext)!;
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const source = transfer?.fromArea === data.area;
  const destination = transfer?.toArea === data.area;
  const dimmed = p.focus && !!transfer && !source && !destination;
  return (
    <div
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
      {data.area === "memory" ? (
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

function CanvasTools({ resetLayout }: { resetLayout: () => void }) {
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
        <span>Drag cards by their title. Drag the background to pan.</span>
      </div>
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
  const value = useMemo(() => p, [p]);
  function resetLayout() {
    setNodes((nodes) =>
      nodes.map((n) => ({ ...n, position: positions[n.data.area] })),
    );
    requestAnimationFrame(() => {
      fitView({ padding: 0.12, maxZoom: 1 });
      notifyLayout();
    });
  }
  return (
    <SceneContext.Provider value={value}>
      <CanvasTools resetLayout={resetLayout} />
      <div
        className="execution-canvas"
        data-execution-canvas
        aria-label="Execution canvas"
      >
        <ReactFlow<CardNode>
          nodes={nodes}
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
          maxZoom={1.8}
          nodesConnectable={false}
          deleteKeyCode={null}
          colorMode="dark"
          panOnDrag
          zoomOnDoubleClick={false}
          zoomOnScroll={false}
          zoomOnPinch
          selectionOnDrag={false}
          preventScrolling={false}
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
