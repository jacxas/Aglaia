// ─── NEXUS v25 · Atomic Primitives ───────────────────────────────────────────
import type { ReactNode, MouseEvent } from "react";
import { cn } from "../utils/cn";

// ── Glass Panel ────────────────────────────────────────────────────────────────
interface PanelProps {
  children: ReactNode;
  className?: string;
  glow?: "cyan" | "violet" | "amber" | "emerald" | "rose" | "none";
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}
const GLOW_MAP = {
  cyan:    "border-cyan-500/25 shadow-cyan-500/10",
  violet:  "border-violet-500/25 shadow-violet-500/10",
  amber:   "border-amber-500/25 shadow-amber-500/10",
  emerald: "border-emerald-500/25 shadow-emerald-500/10",
  rose:    "border-rose-500/25 shadow-rose-500/10",
  none:    "border-white/5",
};
export function Panel({ children, className, glow = "none", onClick, onMouseEnter, onMouseLeave }: PanelProps) {
  return (
    <div
      className={cn(
        "relative rounded-2xl border backdrop-blur-xl overflow-hidden",
        "bg-gradient-to-br from-slate-950/95 via-slate-900/80 to-slate-950/90",
        "shadow-2xl transition-all duration-300",
        GLOW_MAP[glow],
        className
      )}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* top-edge highlight */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent pointer-events-none" />
      {children}
    </div>
  );
}

// ── Btn ────────────────────────────────────────────────────────────────────────
interface BtnProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "xs" | "sm" | "md";
  disabled?: boolean;
  className?: string;
  full?: boolean;
}
const BTN_VARIANT = {
  primary:   "bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-lg shadow-cyan-500/20 hover:brightness-110",
  secondary: "bg-slate-800/70 text-slate-300 border border-slate-700/50 hover:border-cyan-500/40 hover:text-slate-100",
  ghost:     "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40",
  danger:    "bg-gradient-to-r from-red-500/80 to-rose-600/80 text-white hover:brightness-110",
};
const BTN_SIZE = {
  xs: "px-2.5 py-1 text-[11px] rounded-lg",
  sm: "px-3.5 py-1.5 text-xs rounded-xl",
  md: "px-5 py-2.5 text-sm rounded-xl",
};
export function Btn({ children, onClick, variant = "primary", size = "md", disabled, className, full }: BtnProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "relative overflow-hidden font-medium tracking-wide transition-all duration-200 active:scale-95",
        "disabled:opacity-40 disabled:cursor-not-allowed",
        BTN_VARIANT[variant],
        BTN_SIZE[size],
        full && "w-full",
        className
      )}
    >
      {children}
    </button>
  );
}

// ── Badge ─────────────────────────────────────────────────────────────────────
interface BadgeProps { label: string; dot?: "cyan" | "amber" | "emerald" | "rose" | "slate"; small?: boolean }
const DOT_COLOR = {
  cyan:    "bg-cyan-400 shadow-[0_0_6px_theme(colors.cyan.400)]",
  amber:   "bg-amber-400 shadow-[0_0_6px_theme(colors.amber.400)]",
  emerald: "bg-emerald-400 shadow-[0_0_6px_theme(colors.emerald.400)]",
  rose:    "bg-rose-400 shadow-[0_0_6px_theme(colors.rose.400)]",
  slate:   "bg-slate-500",
};
export function Badge({ label, dot = "slate", small }: BadgeProps) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 font-medium rounded-full border backdrop-blur-md",
      "bg-slate-900/60 border-slate-700/40 text-slate-300",
      small ? "px-2 py-0.5 text-[10px]" : "px-3 py-1 text-xs"
    )}>
      <span className={cn("rounded-full shrink-0", small ? "w-1 h-1" : "w-1.5 h-1.5", DOT_COLOR[dot])} />
      {label}
    </span>
  );
}

// ── ProgressArc (ring) ────────────────────────────────────────────────────────
export function ProgressRing({ pct, size = 40, stroke = 3, color = "#22d3ee" }: { pct: number; size?: number; stroke?: number; color?: string }) {
  const r   = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round"
        style={{ transition: "stroke-dasharray 0.4s ease" }}
      />
    </svg>
  );
}

// ── BarChart mini ─────────────────────────────────────────────────────────────
export function MiniBar({ pct, color = "from-cyan-400 to-violet-500" }: { pct: number; color?: string }) {
  return (
    <div className="h-1 bg-slate-800/80 rounded-full overflow-hidden">
      <div
        className={cn("h-full bg-gradient-to-r rounded-full transition-all duration-700", color)}
        style={{ width: `${Math.min(100, pct)}%` }}
      />
    </div>
  );
}

// ── Chip ─────────────────────────────────────────────────────────────────────
export function Chip({ label }: { label: string }) {
  return (
    <span className="inline-block px-2 py-0.5 rounded-md bg-slate-800/50 border border-slate-700/30 text-[10px] text-slate-400 font-mono">
      {label}
    </span>
  );
}

// ── Section heading ──────────────────────────────────────────────────────────
export function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between mb-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-100">{title}</h2>
        {sub && <p className="text-sm text-slate-500 mt-0.5">{sub}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
