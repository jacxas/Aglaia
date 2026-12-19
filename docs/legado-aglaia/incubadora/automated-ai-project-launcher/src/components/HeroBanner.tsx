// ─── NEXUS v25 · Hero Banner ────────────────────────────────────────────────
// Paradigm 5: Living, streaming welcome panel with spatial accents.

import { useEffect, useState } from "react";
import { StreamText } from "./StreamText";
import { Magnetic } from "./MagneticElement";
import { FluidCard } from "./FluidCard";

const NODES = [
  { label: "OLLAMA",    accent: "#06b6d4" },
  { label: "SDWEBUI",   accent: "#a855f7" },
  { label: "COMFY",     accent: "#f59e0b" },
  { label: "LLAMA.CPP", accent: "#10b981" },
  { label: "OPENHANDS", accent: "#ec4899" },
];

function FloatingNodes() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {NODES.map((n, i) => (
        <div
          key={n.label}
          className="absolute opacity-20 font-mono text-[9px] tracking-widest font-bold"
          style={{
            top: `${15 + (i * 17) % 65}%`,
            left: `${5 + (i * 23) % 80}%`,
            color: n.accent,
            textShadow: `0 0 12px ${n.accent}90`,
            animation: `drift-${i % 3} ${8 + i}s ease-in-out infinite alternate`,
          }}
        >
          {n.label}
        </div>
      ))}
      {/* Drift keyframes via template inside a style tag */}
      <style>{`
        @keyframes drift-0 { from { transform: translate(0,0) rotate(-2deg); } to { transform: translate(20px,15px) rotate(2deg); } }
        @keyframes drift-1 { from { transform: translate(0,0) rotate(1deg); }  to { transform: translate(-15px,20px) rotate(-1deg); } }
        @keyframes drift-2 { from { transform: translate(0,0) rotate(-1deg); } to { transform: translate(12px,-18px) rotate(3deg); } }
      `}</style>
    </div>
  );
}

export function HeroBanner({ totalNodes, installedCount }: { totalNodes: number; installedCount: number }) {
  const [streamKey, setStreamKey] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setStreamKey((k) => k + 1), 10000);
    return () => clearInterval(iv);
  }, []);

  return (
    <FluidCard className="p-8 mb-7 relative overflow-hidden" accentColor="rgba(6,182,212,0.15)">
      <FloatingNodes />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl space-y-3">
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_theme(colors.emerald.400)]" />
              QUANTUM LINK · 2046
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white leading-tight">
            <StreamText
              keyId={`hero-${streamKey}`}
              text="Run open-source AI. One click. Zero terminals."
              speed={16}
              variance={0.7}
              className="bg-gradient-to-r from-white via-cyan-200 to-violet-300 bg-clip-text text-transparent"
            />
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed max-w-md">
            Discover, install, and launch any open-source AI tool in a fully isolated
            sandbox. Every manifest is public, verifiable, and human-readable.
          </p>
        </div>

        <div className="flex gap-3 shrink-0">
          <Magnetic strength={0.5} rotate>
            <div className="px-6 py-4 rounded-2xl bg-gradient-to-br from-cyan-500/15 to-violet-500/15 border border-cyan-500/25 backdrop-blur-xl text-center">
              <div className="text-3xl font-bold bg-gradient-to-br from-cyan-300 to-violet-400 bg-clip-text text-transparent">{totalNodes}</div>
              <div className="text-[10px] font-mono text-slate-400 tracking-widest mt-1">VETTED NODES</div>
            </div>
          </Magnetic>
          <Magnetic strength={0.5} rotate>
            <div className="px-6 py-4 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-cyan-500/15 border border-emerald-500/25 backdrop-blur-xl text-center">
              <div className="text-3xl font-bold bg-gradient-to-br from-emerald-300 to-cyan-400 bg-clip-text text-transparent">{installedCount}</div>
              <div className="text-[10px] font-mono text-slate-400 tracking-widest mt-1">IN SANDBOX</div>
            </div>
          </Magnetic>
        </div>
      </div>

      {/* Thin wave divider at bottom */}
      <svg className="absolute bottom-0 left-0 w-full h-4 opacity-40" preserveAspectRatio="none">
        <path d="M0,8 Q150,0 300,8 T600,8 T900,8 T1200,8 T1500,8" stroke="url(#grad)" fill="none" strokeWidth="1">
          <animate attributeName="d" dur="8s" repeatCount="indefinite"
            values="
              M0,8 Q150,0 300,8 T600,8 T900,8 T1200,8 T1500,8;
              M0,8 Q150,16 300,8 T600,8 T900,8 T1200,8 T1500,8;
              M0,8 Q150,0 300,8 T600,8 T900,8 T1200,8 T1500,8
            " />
        </path>
        <defs>
          <linearGradient id="grad" x1="0" x2="1">
            <stop offset="0" stopColor="#06b6d4" stopOpacity="0" />
            <stop offset="0.5" stopColor="#a855f7" stopOpacity="0.8" />
            <stop offset="1" stopColor="#06b6d4" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </FluidCard>
  );
}
