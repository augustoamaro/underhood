"use client";
import { Menu } from "./Menu";

export const speeds = [0.25, 0.5, 1, 1.5, 2, 3] as const;

export function SpeedMenu({
  speed,
  onSpeed,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
}) {
  return (
    <Menu
      className="speed-menu"
      label="Speed"
      value={speed}
      options={speeds.map((s) => ({ value: s, label: `${s}×` }))}
      onChange={onSpeed}
    />
  );
}
