// ─── NEXUS v25 · Fluid Glass Card ───────────────────────────────────────────
// Paradigm 5: Continuous light-field gradients that track cursor.
// Card surface is not static glass — it's a live chromatic field.

import { useEffect, useRef, useState } from "react";
import { cn } from "../utils/cn";

interface Props {
  children: React.ReactNode;
  className?: string;
  glow?: "cyan" | "violet" | "amber" | "emerald" | "rose" | "none";
  accentColor?: string;
}

const GLOW_CSS: Record<string, string> = {
  cyan:    "hover:shadow-cyan-500/20 border-cyan-500/15",
  violet:  "hover:shadow-violet-500/20 border-violet-500/15",
  amber:   "hover:shadow-amber-500/20 border-amber-500/15",
  emerald: "hover:shadow-emerald-500/20 border-emerald-500/15",
  rose:    "hover:shadow-rose-500/20 border-rose-500/15",
  none:    "border-white/5",
};

export function FluidCard({ children, className, glow = "none", accentColor }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 50, y: 50, active: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      setPos({
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
        active: true,
      });
    };
    const onLeave = () => setPos((p) => ({ ...p, active: false }));

    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    return () => {
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "relative rounded-2xl border backdrop-blur-2xl overflow-hidden",
        "bg-slate-950/85 shadow-2xl transition-all duration-300",
        GLOW_CSS[glow],
        className
      )}
      style={{ transform: "translateZ(0)" }}
    >
      {/* Animated chromatic light-spot that follows cursor */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `
            radial-gradient(600px circle at ${pos.x}% ${pos.y}%,
              ${accentColor ?? "rgba(34,211,238,0.12)"} 0%,
              transparent 40%),
            radial-gradient(400px circle at ${pos.x}% ${pos.y}%,
              rgba(139,92,246,0.08) 0%,
              transparent 40%)
          `,
        }}
      />
      {/* Subtle top edge highlight */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
