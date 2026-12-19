// ─── NEXUS v25 · Sidebar ─────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import type { SystemTelemetry } from "../types";
import { MiniBar } from "./Primitives";
import { cn } from "../utils/cn";

type Tab = "discover" | "library" | "security" | "terminal";

interface SidebarProps {
  active: Tab;
  onNav: (t: Tab) => void;
  installedCount: number;
  runningCount: number;
}

const NAV: { id: Tab; label: string; glyph: string }[] = [
  { id: "discover", label: "Discover",  glyph: "⬡" },
  { id: "library",  label: "Library",   glyph: "◈" },
  { id: "security", label: "Security",  glyph: "⟁" },
  { id: "terminal", label: "Terminal",  glyph: "⌨" },
];

function useTelemetry(): SystemTelemetry {
  const [tele, setTele] = useState<SystemTelemetry>({ cpu: 18, ram: 34, disk: 52, processes: 3, uptime: 0 });
  useEffect(() => {
    const iv = setInterval(() => {
      setTele((t) => ({
        cpu:       clamp(t.cpu + gauss(8), 5, 92),
        ram:       clamp(t.ram + gauss(3), 20, 88),
        disk:      t.disk,
        processes: t.processes,
        uptime:    t.uptime + 1,
      }));
    }, 2500);
    return () => clearInterval(iv);
  }, []);
  return tele;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const gauss = (s: number) => (Math.random() + Math.random() - 1) * s;

export function Sidebar({ active, onNav, installedCount, runningCount }: SidebarProps) {
  const tele = useTelemetry();
  const [clock, setClock] = useState("");
  useEffect(() => {
    const iv = setInterval(() => {
      setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    }, 1000);
    setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    return () => clearInterval(iv);
  }, []);

  return (
    <aside className="w-64 shrink-0 flex flex-col border-r border-white/5 bg-slate-950/70 backdrop-blur-2xl">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/5">
        <div className="flex items-center gap-3">
          {/* Animated logo mark */}
          <div className="relative w-9 h-9 shrink-0">
            <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 opacity-80 blur-sm animate-pulse" />
            <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-cyan-500 to-violet-600 flex items-center justify-center">
              <span className="text-white text-base font-bold">N</span>
            </div>
          </div>
          <div className="leading-none">
            <div className="text-base font-bold tracking-widest text-white">NEXUS</div>
            <div className="text-[10px] font-mono text-slate-500 tracking-widest mt-0.5">v25 · 2046</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {NAV.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNav(item.id)}
              className={cn(
                "w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium",
                "transition-all duration-200 group",
                isActive
                  ? "bg-gradient-to-r from-cyan-500/10 to-violet-500/10 text-cyan-300 border border-cyan-500/20"
                  : "text-slate-500 hover:text-slate-200 hover:bg-slate-800/30 border border-transparent"
              )}
            >
              <span className="flex items-center gap-2.5">
                <span className={cn("text-base transition-transform duration-300", isActive && "scale-110")}>
                  {item.glyph}
                </span>
                {item.label}
              </span>
              {item.id === "library" && installedCount > 0 && (
                <span className={cn(
                  "text-[10px] font-mono px-1.5 py-0.5 rounded-full",
                  runningCount > 0
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-700/60 text-slate-400"
                )}>
                  {runningCount > 0 ? `${runningCount} live` : installedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Telemetry block */}
      <div className="px-4 py-4 border-t border-white/5 space-y-3">
        <div className="text-[10px] font-mono text-slate-600 tracking-widest mb-1">SYS TELEMETRY</div>
        {([
          { label: "CPU",  val: tele.cpu,  color: "from-cyan-500 to-violet-500" },
          { label: "RAM",  val: tele.ram,  color: "from-violet-500 to-pink-500" },
          { label: "DISK", val: tele.disk, color: "from-emerald-500 to-cyan-500" },
        ] as const).map((row) => (
          <div key={row.label} className="space-y-1">
            <div className="flex justify-between text-[10px] font-mono">
              <span className="text-slate-500">{row.label}</span>
              <span className="text-slate-400">{row.val.toFixed(0)}%</span>
            </div>
            <MiniBar pct={row.val} color={row.color} />
          </div>
        ))}
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 pt-1">
          <span>{clock}</span>
          <span>{tele.processes} proc</span>
        </div>
      </div>
    </aside>
  );
}
