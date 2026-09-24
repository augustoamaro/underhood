"use client";
import { Arrowed } from "../components/Arrowed";
import {
  ArrowRight,
  Boxes,
  Braces,
  Component,
  Crosshair,
  Database,
  FileCode2,
  Globe,
  Layers,
  MessageSquare,
  MoveRight,
  RotateCcw,
  Terminal,
  Timer,
  Waypoints,
} from "lucide-react";
import { useJourney } from "../animation/useJourney";
import {
  areaLabels,
  type Area,
  type Transfer,
} from "../animation/animationController";
import { formatValue, type ExecutionEvent } from "../trace/events";
import { Rich } from "../components/Rich";
import { describeEvent } from "../trace/describeEvent";
const icons = {
  code: FileCode2,
  memory: Database,
  evaluation: Braces,
  stack: Layers,
  console: Terminal,
  input: MessageSquare,
  heap: Boxes,
  loop: Timer,
  components: Component,
  browser: Globe,
};
export function transferValue(transfer: Transfer) {
  return transfer.label === "function" ||
    transfer.label === "call" ||
    transfer.label === "execution"
    ? String(transfer.value)
    : formatValue(transfer.value);
}
function Station({
  area,
  label,
  role,
  active,
}: {
  area: Area;
  label: string;
  role: "source" | "destination";
  active: boolean;
}) {
  const Icon = icons[area];
  return (
    <div
      className={`transfer-station ${active ? "station-engaged" : ""}`}
      title={`${role === "source" ? "From" : "To"} ${areaLabels[area]}: ${label}`}
    >
      <span className="station-icon">
        <Icon size={18} />
      </span>
      <div>
        <span className="station-role">
          <span className="station-direction">
            {role === "source" ? "From" : "To"}
          </span>{" "}
          <span className="station-area">{areaLabels[area]}</span>
        </span>
        <strong title={label}>{label}</strong>
      </div>
      <span className="station-port" />
    </div>
  );
}
export function TransferDock({
  event,
  focus,
  onFocus,
  onReplay,
}: {
  event?: ExecutionEvent;
  focus: boolean;
  onFocus: () => void;
  onReplay: () => void;
}) {
  const journey = useJourney();
  const transfer = event ? journey.transfers[journey.active] : undefined;
  const isArrived =
    journey.phase === "receive" ||
    journey.phase === "resolve" ||
    journey.settled;
  const description = describeEvent(event);
  return (
    <section
      className={`transfer-dock tone-${transfer?.tone ?? description.tone}`}
      aria-label="Value transfer"
      data-phase={journey.phase}
    >
      <div className="transfer-dock-heading">
        <div>
          <Waypoints size={14} />
          <span>{transfer ? "Follow this value" : "Follow the execution"}</span>
          {transfer && (
            <span className="transfer-count">
              {journey.active + 1} / {journey.transfers.length}
            </span>
          )}
        </div>
        <div className="transfer-tools">
          <button
            onClick={onFocus}
            aria-pressed={focus}
            className={focus ? "tool-active" : ""}
            title="Dim panels outside the active route"
          >
            <Crosshair size={13} /> Focus path
          </button>
          <span />
          <button
            onClick={onReplay}
            disabled={!event}
            aria-label="Replay this step"
            title="Watch this step again without advancing"
          >
            <RotateCcw size={13} /> Replay step
          </button>
        </div>
      </div>
      {transfer ? (
        <div className="transfer-itinerary">
          <Station
            area={transfer.fromArea}
            label={transfer.fromLabel}
            role="source"
            active={journey.phase === "source"}
          />
          <div
            className={`dock-rail ${journey.phase !== "source" ? "rail-powered" : ""}`}
          >
            <span />
            <ArrowRight size={17} />
          </div>
          <div
            className={`payload-cartridge ${journey.phase === "travel" ? "cartridge-moving" : ""}`}
          >
            <span className="cartridge-label">{transfer.label}</span>
            <code title={transferValue(transfer)}>
              <Arrowed>{transferValue(transfer)}</Arrowed>
            </code>
            <span className="cartridge-contact" />
          </div>
          <div className={`dock-rail ${isArrived ? "rail-powered" : ""}`}>
            <span />
            <ArrowRight size={17} />
          </div>
          <Station
            area={transfer.toArea}
            label={transfer.toLabel}
            role="destination"
            active={isArrived}
          />
        </div>
      ) : (
        <div className="transfer-resting">
          <div className="resting-route">
            {description.route.map((label, i) => (
              <span key={i}>
                {i > 0 && <MoveRight size={21} />}
                <b>{label}</b>
              </span>
            ))}
          </div>
          <p>
            {event ? (
              <Rich>{description.title}</Rich>
            ) : (
              "Press Step. A value lights up, travels, and clicks into place."
            )}
          </p>
        </div>
      )}
    </section>
  );
}
