// ─── NEXUS v25 · Topbar ───────────────────────────────────────────────────────
import { useState } from "react";

interface TopbarProps {
  tab: string;
  activeInstall: string | null;
  onSearch?: (q: string) => void;
}

export function Topbar({ tab, activeInstall, onSearch }: TopbarProps) {
  const [q, setQ] = useState("");

  return (
    <header className="h-13 shrink-0 flex items-center justify-between px-6 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl">
      {/* Window chrome */}
      <div className="flex items-center gap-4">
        <div className="flex gap-1.5 items-center">
          <span className="w-3 h-3 rounded-full bg-red-500/70   shadow-[0_0_6px_rgba(239,68,68,0.4)]" />
          <span className="w-3 h-3 rounded-full bg-yellow-400/70 shadow-[0_0_6px_rgba(234,179,8,0.4)]" />
          <span className="w-3 h-3 rounded-full bg-emerald-500/70 shadow-[0_0_6px_rgba(52,211,153,0.4)]" />
        </div>
        <span className="text-[11px] text-slate-600 font-mono select-none">
          nexus@v25 · <span className="text-slate-500">{tab}</span>
        </span>
      </div>

      {/* Search bar (visible on discover) */}
      {tab === "discover" && (
        <div className="flex-1 max-w-xs mx-6">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 text-xs">⌕</span>
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); onSearch?.(e.target.value); }}
              placeholder="Search nodes…"
              className="w-full bg-slate-900/60 border border-slate-800/60 rounded-xl pl-7 pr-3 py-1.5 text-xs text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500/40 transition-colors"
            />
          </div>
        </div>
      )}

      {/* Status pill */}
      <div className="flex items-center gap-2">
        {activeInstall ? (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-[11px] font-mono text-cyan-300">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
            Installing…
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/8 border border-emerald-500/15 text-[11px] font-mono text-emerald-400/80">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(52,211,153,0.6)]" />
            Quantum link active
          </div>
        )}
      </div>
    </header>
  );
}
