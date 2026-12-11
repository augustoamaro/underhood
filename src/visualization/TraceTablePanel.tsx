"use client";
import { CardHelp } from "../components/CardHelp";
import { useEffect, useMemo, useRef } from "react";
import { Table2 } from "lucide-react";
import type { TraceCell, TraceTable } from "../trace/traceTable";

/** How many rows stay drawn: a long loop would bury the recent ones. */
const WINDOW = 200;

/**
 * The run as a dry run table: one row per line executed, one column per
 * variable and per box, filled in as far as the step being shown. What a
 * line wrote stands out; what it only carried over is faint, so every row
 * still reads as the whole state.
 */
export function TraceTablePanel({
  table,
  index,
  onSeek,
}: {
  table: TraceTable;
  index: number;
  onSeek: (index: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Rows that have begun by this step; the last of them is the one running.
  const reached = useMemo(() => {
    let end = 0;
    while (end < table.rows.length && table.rows[end].first <= index) end++;
    return end;
  }, [table, index]);
  // Each column's latest write so far: its step marks the current value, and
  // a column with none yet is not drawn.
  const latest = useMemo(() => {
    const at = new Map<string, number>();
    for (const row of table.rows.slice(0, reached))
      for (const [key, writes] of Object.entries(row.cells))
        for (const write of writes)
          if (write.step <= index) at.set(key, write.step);
    return at;
  }, [table, index, reached]);
  const columns = table.columns.filter((column) => latest.has(column.key));
  const groups = columns.reduce<{ label: string; span: number }[]>(
    (all, column) => {
      const last = all.at(-1);
      if (last?.label === column.group) last.span++;
      else all.push({ label: column.group, span: 1 });
      return all;
    },
    [],
  );
  const first = Math.max(0, reached - WINDOW);
  const rows = table.rows.slice(first, reached);
  const seen = (cells: TraceCell[]) => cells.filter((c) => c.step <= index);
  useEffect(() => {
    const box = scroller.current;
    const row = box?.querySelector<HTMLElement>('tr[aria-current="step"]');
    const grid = row?.closest("table");
    if (!box || !row || !grid) return;
    // Offsets, not screen boxes: the canvas around the card may be zoomed.
    const head = grid.tHead?.offsetHeight ?? 0;
    const top = grid.offsetTop + row.offsetTop;
    if (top - head < box.scrollTop) box.scrollTop = top - head;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top + row.offsetHeight - box.clientHeight;
  }, [index, reached]);
  return (
    <section className="panel table-panel" aria-label="Trace table">
      <div className="panel-heading">
        <h2>
          <Table2 size={15} /> Trace table
        </h2>
        <CardHelp card="Trace table">
          Each line the program runs becomes a row here.
        </CardHelp>
        <span className="count-badge">{reached}</span>
      </div>
      {reached === 0 ? (
        <p className="card-empty">no rows yet</p>
      ) : (
        <div className="table-scroll" ref={scroller}>
          {first > 0 && <p className="table-earlier">{first} earlier rows</p>}
          <table className="trace-table">
            <thead>
              <tr className="table-groups">
                <th colSpan={2} />
                {groups.map((group, i) => (
                  <th key={i} colSpan={group.span} className="table-group">
                    {group.label}
                  </th>
                ))}
                <th />
              </tr>
              <tr>
                <th scope="col">Line</th>
                <th scope="col">Check</th>
                {columns.map((column) => (
                  <th
                    scope="col"
                    key={column.key}
                    className={
                      column.kind === "box"
                        ? "table-col table-box"
                        : "table-col"
                    }
                  >
                    {column.label}
                  </th>
                ))}
                <th scope="col">Output</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={row.first}
                  aria-current={first + i === reached - 1 ? "step" : undefined}
                  onClick={() => onSeek(row.last)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      title={`Go to line ${row.line}, step ${row.last + 1}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSeek(row.last);
                      }}
                    >
                      {row.line}
                    </button>
                  </th>
                  <td className="table-check">
                    {seen(row.check).map((cell) => (
                      <div key={cell.step}>{cell.text}</div>
                    ))}
                  </td>
                  {columns.map((column) => {
                    // The last write this line had made by the step shown.
                    const written = row.cells[column.key];
                    const cell = seen(written ?? []).at(-1);
                    // A line that did not write the column carries its value.
                    const carried = written ? undefined : row.live[column.key];
                    return (
                      <td
                        key={column.key}
                        className="table-value"
                        data-current={
                          cell && latest.get(column.key) === cell.step
                            ? true
                            : undefined
                        }
                        data-carried={carried !== undefined ? true : undefined}
                      >
                        {cell?.text ?? carried ?? ""}
                      </td>
                    );
                  })}
                  <td className="table-output">
                    {seen(row.output).map((cell) => (
                      <div key={cell.step}>{cell.text}</div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
