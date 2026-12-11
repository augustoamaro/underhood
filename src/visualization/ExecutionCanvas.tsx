"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Focus,
  ListChecks,
  LocateFixed,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  Table2,
  Ellipsis,
} from "lucide-react";
import { useJourney } from "../animation/useJourney";
import { edgeSigns, type Placed, type Side } from "../animation/edgeSigns";
import type { ExecutionEvent, LoopKind, RuntimeState } from "../trace/events";
import {
  CARD_WIDTH,
  CODE_WIDTH,
  INPUT_HEIGHT,
  STEPS_HEIGHT,
  TABLE_HEIGHT,
  arranged,
  canvasCardSize,
  canvasFrame,
  engagedOutOfView,
  followCanvasTarget,
  followCameraDuration,
  layoutFor,
  layouts,
  notifyLayout,
  settle,
  type CardArea,
  type LayoutKind,
  type FollowCameraState,
} from "../animation/canvasLayout";
import { Menu } from "../components/Menu";
import { MemoryPanel } from "./MemoryPanel";
import { scrollsItself } from "./wheel";
import { ExecutionFlow } from "./ExecutionFlow";
import { CallStack } from "./CallStack";
import { ConsolePanel } from "./ConsolePanel";

type CardNode = Node<{ area: CardArea }, "runtime">;
export type CanvasProps = Props;
type Props = {
  state: RuntimeState;
  event?: ExecutionEvent;
  /** What the step's words name: Focus path keeps it readable. */
  cited: { names: Set<string>; refs: Set<string> };
  loop?: ExecutionEvent;
  loopKind?: LoopKind;
  speed: number;
  focus: boolean;
  /** Source editor, rendered as a canvas card so it pans and zooms too. */
  codePanel: ReactNode;
  /** The run so far, in words. */
  stepsPanel: ReactNode;
  /** JS·TS only: the run as a dry run table, one row per line executed. */
  tablePanel?: ReactNode;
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
  domPanel?: ReactNode;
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
const cardLabels: Record<CardArea, string> = {
  code: "Code",
  memory: "Memory",
  evaluation: "Evaluation",
  stack: "Call stack",
  console: "Output",
  heap: "Heap",
  loop: "Event loop",
  input: "Input",
  components: "Components",
  browser: "Browser",
  dom: "DOM",
  steps: "Steps",
  table: "Trace table",
};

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
        const { overflowX, overflowY } = getComputedStyle(node);
        if (
          node.tagName === "TEXTAREA" ||
          scrollsItself(e, {
            overflowX,
            overflowY,
            scrollWidth: node.scrollWidth,
            clientWidth: node.clientWidth,
            scrollHeight: node.scrollHeight,
            clientHeight: node.clientHeight,
          })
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
  const ref = useScrollBeforeZoom();
  return <CardFrame area={data.area} p={p} frameRef={ref} />;
}
/** A card: what it shows, and its part in the step's journey. The canvas
    places it as a node; the React stage places it in its own layout. */
export function CardFrame({
  area,
  p,
  frameRef,
}: {
  area: CardArea;
  p: Props;
  frameRef?: Ref<HTMLDivElement>;
}) {
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const source = transfer?.fromArea === area;
  const destination = transfer?.toArea === area;
  // The steps and the trace table are records, never part of a journey:
  // they stay readable. A card the step's words name stays too, with only
  // what they name at full strength.
  const aside = p.focus && !!transfer && !source && !destination;
  const named =
    (area === "memory" && p.cited.names.size > 0) ||
    (area === "heap" && p.cited.refs.size > 0);
  const dimmed = aside && !named && area !== "steps" && area !== "table";
  return (
    <div
      ref={frameRef}
      className={`runtime-card tone-${transfer?.tone ?? "blue"} ${dimmed ? "card-dimmed" : ""} ${aside && named ? "card-cited" : ""} ${source || destination ? "card-engaged" : ""}`}
      data-card={area}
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
      {area === "code" ? (
        p.codePanel
      ) : area === "steps" ? (
        p.stepsPanel
      ) : area === "table" ? (
        p.tablePanel
      ) : area === "input" ? (
        p.inputPanel
      ) : area === "heap" ? (
        p.heapPanel
      ) : area === "loop" ? (
        p.loopPanel
      ) : area === "components" ? (
        p.componentsPanel
      ) : area === "browser" ? (
        p.browserPanel
      ) : area === "dom" ? (
        p.domPanel
      ) : area === "memory" ? (
        <MemoryPanel
          state={p.state}
          event={p.event}
          cited={p.cited.names}
          speed={p.speed}
          onExplain={p.onExplain}
        />
      ) : area === "evaluation" ? (
        <ExecutionFlow
          event={p.event}
          loop={p.loop}
          loopKind={p.loopKind}
          speed={p.speed}
        />
      ) : area === "stack" ? (
        <CallStack frames={p.state.stack} speed={p.speed} />
      ) : (
        <ConsolePanel entries={p.state.console} speed={p.speed} />
      )}
    </div>
  );
}
const nodeTypes = { runtime: RuntimeCard };

/** The names the cards carry in their own headings. */
export const cardTitles: Record<CardArea, string> = {
  code: "Code",
  memory: "Execution context",
  evaluation: "Expression lab",
  stack: "Call stack",
  console: "Console",
  heap: "Heap",
  loop: "Event loop",
  input: "Program input",
  components: "Components",
  browser: "Browser",
  dom: "DOM",
  steps: "Steps",
  table: "Trace table",
};
const beyond: Record<Side, string> = {
  left: "off to the left",
  right: "off to the right",
  top: "above the view",
  bottom: "below the view",
};
const towards: Record<Side, typeof ChevronRight> = {
  left: ChevronLeft,
  right: ChevronRight,
  top: ChevronUp,
  bottom: ChevronDown,
};

/** A sign on the edge for each card the view leaves out: its name, pointing
    the way, and a click brings it in. Its own component, so a pan redraws
    only the signs. */
function EdgeSigns({
  cards,
  size,
  onGo,
}: {
  cards: Placed[];
  size: { width: number; height: number };
  onGo: (area: CardArea) => void;
}) {
  const view = useViewport();
  return edgeSigns(cards, view, size).map(({ id, side, at }) => {
    const Arrow = towards[side];
    const title = cardTitles[id as CardArea];
    return (
      <button
        key={id}
        type="button"
        className="edge-sign"
        data-side={side}
        style={side === "left" || side === "right" ? { top: at } : { left: at }}
        aria-label={`Show ${title}, ${beyond[side]}`}
        onClick={() => onGo(id as CardArea)}
      >
        {side === "left" && <Arrow size={13} />}
        {title}
        {side !== "left" && <Arrow size={13} />}
      </button>
    );
  });
}

function CanvasTools({
  resetLayout,
  follow,
  onFollow,
  steps,
  onSteps,
  table,
  onTable,
  onFit,
  onFocus,
  cards,
  selected,
  onCard,
  onManualZoom,
}: {
  resetLayout: () => void;
  follow: boolean;
  onFollow: () => void;
  steps: boolean;
  onSteps: () => void;
  table: boolean;
  onTable?: () => void;
  onFit: () => void;
  onFocus: () => void;
  cards: CardArea[];
  selected: CardArea | "all";
  onCard: (area: CardArea | "all") => void;
  onManualZoom: () => void;
}) {
  const { zoomIn, zoomOut } = useReactFlow<CardNode>();
  const { zoom } = useViewport();
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const active = [transfer?.fromArea, transfer?.toArea].filter(
    // Every area a value can travel to is a card; the steps, the table and
    // the DOM tree are not.
    (area): area is Exclude<CardArea, "steps" | "table" | "dom"> =>
      !!area && area in positions,
  );
  const duration = journey.reduced ? 0 : 180;
  return (
    <div className="canvas-tools" aria-label="Canvas controls">
      <Menu
        label="Show card"
        value={selected}
        options={[
          { value: "all", label: "Overview" },
          ...cards.map((area) => ({ value: area, label: cardLabels[area] })),
        ]}
        onChange={onCard}
        showLabel={false}
        className="canvas-card-menu"
      />
      <div className="canvas-actions">
        <button
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => {
            onManualZoom();
            void zoomOut({ duration });
          }}
        >
          <Minus size={15} />
        </button>
        <span className="canvas-zoom">{Math.round(zoom * 100)}%</span>
        <button
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => {
            onManualZoom();
            void zoomIn({ duration });
          }}
        >
          <Plus size={15} />
        </button>
        <span className="canvas-tools-divider" />
        <button
          aria-label="Fit all cards"
          title="Fit all cards"
          onClick={onFit}
        >
          <Maximize size={15} />
        </button>
        <details
          className="canvas-more"
          data-owns-keys
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}
        >
          <summary
            aria-label="More canvas controls"
            title="More canvas controls"
          >
            <Ellipsis size={17} />
          </summary>
          <div
            className="canvas-more-actions"
            onClick={(event) => {
              const details = event.currentTarget.closest("details");
              if (details) {
                details.open = false;
                details.querySelector("summary")?.focus();
              }
            }}
          >
            <button
              aria-label="Focus active cards"
              title="Focus origin and destination"
              disabled={!active.length}
              onClick={onFocus}
            >
              <Focus size={15} />
              <span>Focus active cards</span>
            </button>
            <button
              aria-label="Steps card"
              aria-pressed={steps}
              title="List the steps so far, in words"
              onClick={onSteps}
            >
              <ListChecks size={15} />
              <span>Steps card</span>
            </button>
            {onTable && (
              <button
                aria-label="Trace table"
                aria-pressed={table}
                title="Fill in a dry run table as the program runs"
                onClick={onTable}
              >
                <Table2 size={15} />
                <span>Trace table</span>
              </button>
            )}
            <button
              aria-label="Follow the value"
              aria-pressed={follow}
              title="Keep the camera on the value as it travels"
              onClick={onFollow}
            >
              <LocateFixed size={15} />
              <span>Follow the value</span>
            </button>
            <button
              aria-label="Reset card positions"
              title="Reset card positions"
              onClick={resetLayout}
            >
              <RotateCcw size={14} />
              <span>Reset positions</span>
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
/** What the camera keeps framed until someone moves it by hand. */
type CameraSubject = { area: CardArea; ids?: string[]; overview: boolean };
function CanvasScene(p: Props) {
  const [nodes, setNodes, onNodesChange] =
    useNodesState<CardNode>(initialNodes);
  const { fitView, setViewport, getViewport, getNodes } =
    useReactFlow<CardNode>();
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [reading, setReading] = useState(false);
  const [selected, setSelected] = useState<CardArea | "all">("code");
  const camera = useRef<CameraSubject | null>({
    area: "code",
    overview: false,
  });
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
  // Off until asked for, and only where there is a table to show.
  const [tableChoice, setTableChoice] = useState(false);
  const showTable = tableChoice && !!p.tablePanel;
  const hasTable = useRef(false);
  const hasHeap = useRef(false);
  const hasLoop = useRef(false);
  const hasReact = useRef(false);
  const value = useMemo(() => p, [p]);
  function frameCards(
    area: CardArea = "code",
    ids?: string[],
    overview = false,
    duration = 0,
  ) {
    aim({ area, ids, overview }, duration);
  }
  const aimed = useRef<{ x: number; y: number; zoom: number } | null>(null);
  /** Point the camera at a subject. With `onlyIfMoved`, a subject whose
      framing has not changed is left alone, so a glide in progress runs on. */
  function aim(view: CameraSubject, duration = 0, onlyIfMoved = false) {
    const box = canvas.current?.getBoundingClientRect();
    if (!box) return;
    const scene = getNodes()
      .filter((n) => !n.hidden)
      .map((n) => ({
        id: n.id,
        ...n.position,
        width:
          n.id === "code"
            ? p.editing
              ? CODE_EDITING_WIDTH
              : CODE_WIDTH
            : CARD_WIDTH,
        height: n.measured?.height ?? (Number(n.style?.height) || 330),
      }));
    const boxes = scene.filter((b) => !view.ids || view.ids.includes(b.id));
    if (!boxes.length) return;
    camera.current = view;
    const frame = canvasFrame(box, boxes, view.area, view.overview, scene);
    const target = { x: frame.x, y: frame.y, zoom: frame.zoom };
    const last = aimed.current;
    if (
      onlyIfMoved &&
      last &&
      Math.abs(last.x - target.x) < 0.5 &&
      Math.abs(last.y - target.y) < 0.5 &&
      Math.abs(last.zoom - target.zoom) < 0.001
    )
      return;
    aimed.current = target;
    if (!view.ids && !view.overview) setReading(frame.focused);
    setSelected(
      view.overview || (!view.ids && !frame.focused) ? "all" : view.area,
    );
    void setViewport(target, { duration });
  }
  function arrange() {
    const box = canvas.current?.getBoundingClientRect();
    const kind = box
      ? layoutFor(
          box.width,
          box.height,
          hasInput.current,
          hasHeap.current,
          hasSteps.current,
          hasTable.current,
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
          hasTable.current,
        ).positions[n.data.area],
      })),
    );
    requestAnimationFrame(() => {
      // Wait for React Flow to measure the mounted cards before choosing
      // whether the full scene can be read at once.
      void fitView({ maxZoom: 1 }).then(() => {
        frameCards();
        notifyLayout();
      });
    });
  }
  // Arrange from the measured canvas on mount, and again whenever the input
  // card joins or leaves the scene.
  const arrangeLatest = useRef(arrange);
  useEffect(() => {
    arrangeLatest.current = arrange;
  });
  useEffect(() => {
    hasInput.current = showInput;
    hasHeap.current = showHeap;
    hasLoop.current = showLoop;
    hasReact.current = showReact;
    hasSteps.current = showSteps;
    hasTable.current = showTable;
    arrangeLatest.current();
  }, [showInput, showHeap, showSteps, showLoop, showReact, showTable]);
  const resizeFrame = useRef(() => {});
  useEffect(() => {
    resizeFrame.current = () => {
      const view = camera.current;
      if (view) aim(view);
    };
  });
  useEffect(() => {
    // Resizing card contents must not reset dragged positions or a manually
    // chosen camera. Automatic and selected-card views keep their subject.
    const frame = requestAnimationFrame(() => resizeFrame.current());
    return () => cancelAnimationFrame(frame);
  }, [size.width, size.height]);
  // Follow whenever the overview would make the content too small to read.
  const journey = useJourney();
  const [followChoice, setFollowChoice] = useState<boolean>();
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
      setRoomy(entry.contentRect.width >= 1900);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const follow = followChoice ?? reading;
  const transfer = journey.transfers[journey.active];
  const leaving = journey.phase === "source";
  const target = transfer
    ? leaving
      ? transfer.fromArea
      : transfer.toArea
    : undefined;
  const following = transfer
    ? followCanvasTarget(journey.phase, transfer.fromArea, transfer.toArea)
    : undefined;
  const previousFollow = useRef<FollowCameraState | undefined>(undefined);
  useEffect(() => {
    const current = {
      runKey: journey.runKey,
      active: journey.active,
      follow,
      paused: journey.paused,
      reduced: journey.reduced,
      speed: p.speed,
    };
    const duration = followCameraDuration(current, previousFollow.current);
    previousFollow.current = current;
    if (duration === null || !following) return;
    frameCards(following.area, following.ids, following.overview, duration);
    const ownedCamera = camera.current;
    return () => {
      // A picker/zoom action may already have started a new camera command
      // before this cleanup runs. Only stop the move this effect still owns.
      if (camera.current === ownedCamera) {
        camera.current = null;
        void setViewport(getViewport(), { duration: 0 });
      }
    };
    // Pickup and travel hold the same overview. Only delivery changes the
    // framing, so the rail keeps both anchors visible throughout the flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    follow,
    following?.area,
    following?.overview,
    journey.runKey,
    journey.active,
    journey.paused,
    journey.reduced,
    p.speed,
    getViewport,
    setViewport,
  ]);
  // With Follow off the camera stays where it was put, except that a step's
  // origin and destination must never sit outside the view: Focus path dims
  // everything else, and a step whose cards are off screen shows nothing.
  useEffect(() => {
    if (follow || !transfer) return;
    const ids = [...new Set([transfer.fromArea, transfer.toArea])];
    const frame = requestAnimationFrame(() => {
      const view = canvas.current?.getBoundingClientRect();
      const cards = ids
        .map((id) =>
          canvas.current
            ?.querySelector(`[data-card="${id}"]`)
            ?.getBoundingClientRect(),
        )
        .filter((box): box is DOMRect => !!box);
      if (view && cards.length && engagedOutOfView(view, cards))
        frameCards(transfer.toArea, ids, false, journey.reduced ? 0 : 180);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, journey.runKey, journey.active]);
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
      frameCards("input", ["input", "code"], false, 180);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.awaitingInput]);
  // The editor needs room; while editing it may overlap its neighbours.
  const shown = useMemo(() => {
    const cardSize = (width: number, height: number) =>
      size.width ? canvasCardSize(size, width, height) : { width, height };
    const sized = nodes
      .map((n) =>
        n.id === "code"
          ? {
              ...n,
              zIndex: p.editing ? 10 : 0,
              style: {
                ...cardSize(
                  p.editing ? CODE_EDITING_WIDTH : CODE_WIDTH,
                  layouts[layout].codeHeight,
                ),
              },
            }
          : n.id === "input"
            ? {
                ...n,
                hidden: !showInput,
                style: cardSize(CARD_WIDTH, INPUT_HEIGHT),
              }
            : n.id === "steps"
              ? {
                  ...n,
                  hidden: !showSteps,
                  style: cardSize(CARD_WIDTH, STEPS_HEIGHT),
                }
              : n.id === "table"
                ? {
                    ...n,
                    hidden: !showTable,
                    style: cardSize(CARD_WIDTH, TABLE_HEIGHT),
                  }
                : n.id === "heap"
                  ? { ...n, hidden: !showHeap }
                  : n.id === "loop"
                    ? { ...n, hidden: !showLoop }
                    : n.id === "components" ||
                        n.id === "browser" ||
                        n.id === "dom"
                      ? { ...n, hidden: !p.browserPanel }
                      : n,
      )
      .map((n) =>
        n.id === "code"
          ? n
          : {
              ...n,
              style: { ...n.style, width: cardSize(CARD_WIDTH, 330).width },
            },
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
    showTable,
    showLoop,
    layout,
    size,
  ]);
  // Where each card sits, for the signs on the canvas edge.
  const placed = useMemo(
    () =>
      shown
        .filter((n) => !n.hidden)
        .map((n) => ({
          id: n.id,
          ...n.position,
          width:
            n.measured?.width ??
            (n.data.area === "code" ? CODE_WIDTH : CARD_WIDTH),
          height: n.measured?.height ?? 0,
        })),
    [shown],
  );
  // Rails follow cards that were moved out of the way.
  const settled = shown.map((n) => n.position.y).join();
  useEffect(() => {
    const frame = requestAnimationFrame(notifyLayout);
    return () => cancelAnimationFrame(frame);
  }, [settled]);
  // A camera aimed at particular cards keeps them whole as they grow. Cards
  // below make room, so a framed pair can otherwise drift out of view.
  const heights = shown
    .filter((n) => !n.hidden)
    .map((n) => Math.round(n.measured?.height ?? 0))
    .join();
  const regrow = useRef(() => {});
  useEffect(() => {
    regrow.current = () => {
      const view = camera.current;
      if (view?.ids && !getNodes().some((n) => n.dragging))
        aim(view, journey.reduced ? 0 : 300 / p.speed, true);
    };
  });
  useEffect(() => {
    const frame = requestAnimationFrame(() => regrow.current());
    return () => cancelAnimationFrame(frame);
  }, [heights]);
  return (
    <SceneContext.Provider value={value}>
      <div
        ref={canvas}
        className="execution-canvas"
        data-compact={size.height > 0 && size.height < 360}
        data-constrained={size.height > 0 && size.height < 490}
        style={
          size.height
            ? ({
                "--canvas-card-height": `${canvasCardSize(size, CARD_WIDTH, 10000).height}px`,
              } as CSSProperties)
            : undefined
        }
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
          onMoveStart={(event) => {
            if (event) camera.current = null;
          }}
          onNodeDrag={notifyLayout}
          onNodeDragStop={notifyLayout}
          fitView
          minZoom={0.1}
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
          <Background color="var(--line-strong)" gap={22} size={1} />
        </ReactFlow>
        <EdgeSigns
          cards={placed}
          size={size}
          onGo={(area) => {
            setFollowChoice(false);
            frameCards(area, [area], false, journey.reduced ? 0 : 180);
          }}
        />
        {/* Overlays, so the canvas keeps the whole height. */}
        <CanvasTools
          resetLayout={arrange}
          follow={follow}
          onFollow={() => setFollowChoice(!follow)}
          steps={showSteps}
          onSteps={() => setStepsChoice(!showSteps)}
          table={showTable}
          onTable={p.tablePanel ? () => setTableChoice(!showTable) : undefined}
          onFit={() => {
            setFollowChoice(false);
            frameCards("code", undefined, true, journey.reduced ? 0 : 180);
          }}
          onFocus={() => {
            if (target && transfer)
              frameCards(
                target as CardArea,
                [transfer.fromArea, transfer.toArea],
                false,
                journey.reduced ? 0 : 180,
              );
          }}
          cards={shown.filter((n) => !n.hidden).map((n) => n.data.area)}
          selected={selected}
          onManualZoom={() => {
            camera.current = null;
          }}
          onCard={(area) => {
            setFollowChoice(false);
            frameCards(
              area === "all" ? "code" : area,
              area === "all" ? undefined : [area],
              area === "all",
              journey.reduced ? 0 : 180,
            );
          }}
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
