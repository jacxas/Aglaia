// ─── NEXUS v25 · Terminal View ────────────────────────────────────────────────
import { useEffect, useRef, useState } from "react";
import type { LogEntry, Project } from "../types";
import { Panel, SectionHead, Btn } from "../components/Primitives";
import { cn } from "../utils/cn";

interface Props {
  logs: LogEntry[];
  projects: Project[];
}

const LEVEL_STYLE: Record<LogEntry["level"], string> = {
  info:    "text-slate-400",
  success: "text-emerald-400",
  warn:    "text-amber-400",
  error:   "text-rose-400",
  cmd:     "text-cyan-300 font-mono",
};

const LEVEL_ICON: Record<LogEntry["level"], string> = {
  info:    "·",
  success: "✓",
  warn:    "⚠",
  error:   "✕",
  cmd:     "$",
};

export function Terminal({ logs, projects }: Props) {
  const onClear = undefined;
  const bottomRef  = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<string>("all");
  const [paused, setPaused] = useState(false);

  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));
  const projectIds = ["all", ...Array.from(new Set(logs.map((l) => l.projectId)))];

  const visible = filter === "all" ? logs : logs.filter((l) => l.projectId === filter);

  useEffect(() => {
    if (!paused) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, paused]);

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col h-full">
      <SectionHead
        title="Neural Terminal"
        sub="Real-time installation log · fully auditable execution trace"
        action={
          <div className="flex gap-2">
            <Btn variant="ghost" size="sm" onClick={() => setPaused((p) => !p)}>
              {paused ? "▶ Resume" : "⏸ Pause"}
            </Btn>
            {onClear && (
              <Btn variant="ghost" size="sm" onClick={onClear}>
                🗑 Clear
              </Btn>
            )}
          </div>
        }
      />

      {/* Project filter tabs */}
      {projectIds.length > 1 && (
        <div className="flex gap-1.5 mb-4 flex-wrap">
          {projectIds.map((id) => {
            const p = projectMap[id];
            return (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-medium border transition-all duration-150",
                  filter === id
                    ? "bg-slate-800/80 border-slate-600/50 text-slate-200"
                    : "border-slate-800/30 text-slate-600 hover:text-slate-400"
                )}
              >
                {id === "all" ? "All" : `${p?.icon ?? ""} ${p?.name ?? id}`}
              </button>
            );
          })}
        </div>
      )}

      {/* Terminal window */}
      <Panel className="flex-1 min-h-0 p-0 flex flex-col">
        {/* Chrome bar */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5 bg-slate-950/60">
          <div className="flex gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
            <div className="w-2.5 h-2.5 rounded-full bg-yellow-400/60" />
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/60" />
          </div>
          <span className="text-[10px] font-mono text-slate-600 ml-2 flex-1">nexus-shell v25 · {visible.length} events</span>
          {paused && <span className="text-[10px] font-mono text-amber-400 animate-pulse">⏸ PAUSED</span>}
        </div>

        {/* Log output */}
        <div className="flex-1 overflow-y-auto p-4 space-y-0.5 font-mono text-[11px] leading-relaxed">
          {visible.length === 0 ? (
            <div className="text-slate-700 mt-4">
              <span className="text-slate-600">›</span>
              {" "}System ready. Awaiting installation commands…
              <span className="inline-block w-1.5 h-3.5 bg-cyan-400 ml-1 align-middle animate-pulse" />
            </div>
          ) : (
            visible.map((log) => (
              <div key={log.id} className="flex gap-2 hover:bg-slate-900/30 rounded px-1 -mx-1 transition-colors">
                <span className="text-slate-700 shrink-0 w-[68px]">[{log.ts}]</span>
                <span className={cn("w-4 shrink-0 text-center", LEVEL_STYLE[log.level])}>
                  {LEVEL_ICON[log.level]}
                </span>
                <span className={LEVEL_STYLE[log.level]}>{log.message}</span>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </Panel>
    </div>
  );
}
