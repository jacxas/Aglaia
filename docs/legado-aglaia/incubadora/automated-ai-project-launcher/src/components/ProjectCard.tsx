// ─── NEXUS v25 · Project Card ─────────────────────────────────────────────────
import { useState } from "react";
import type { Project } from "../types";
import { Panel, Btn, Badge, Chip, MiniBar, ProgressRing } from "./Primitives";
import { cn } from "../utils/cn";

const CATEGORY_GLOW: Record<string, "cyan" | "violet" | "amber" | "emerald" | "rose"> = {
  generative: "violet",
  inference:  "cyan",
  agent:      "amber",
  multimodal: "rose",
  tooling:    "emerald",
};

const DOT_COLOR: Record<string, "cyan" | "amber" | "emerald" | "rose" | "slate"> = {
  generative: "rose",
  inference:  "cyan",
  agent:      "amber",
  multimodal: "rose",
  tooling:    "emerald",
};

const STATUS_LABEL: Record<string, string> = {
  idle:       "Available",
  queued:     "Queued",
  installing: "Installing…",
  ready:      "Installed",
  running:    "Running",
  error:      "Error",
};

interface Props {
  project: Project;
  isInstalling: boolean;
  onInstall: () => void;
  onLaunch: () => void;
  onStop: () => void;
  onViewManifest: () => void;
}

export function ProjectCard({ project, isInstalling, onInstall, onLaunch, onStop, onViewManifest }: Props) {
  const [hovered, setHovered] = useState(false);
  const glow   = CATEGORY_GLOW[project.category] ?? "cyan";
  const dot    = DOT_COLOR[project.category]    ?? "slate";
  const isIdle     = project.status === "idle";
  const isReady    = project.status === "ready";
  const isRunning  = project.status === "running";
  const busy       = project.status === "installing" || isInstalling;

  return (
    <Panel
      glow={hovered ? glow : "none"}
      className={cn(
        "cursor-default select-none transition-transform duration-300",
        hovered && "scale-[1.015]",
        project.featured && "ring-1 ring-cyan-500/20"
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Featured ribbon */}
      {project.featured && (
        <div className="absolute top-0 right-0 px-3 py-0.5 rounded-bl-xl rounded-tr-2xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border-b border-l border-cyan-500/20 text-[9px] font-mono text-cyan-400 tracking-widest">
          FEATURED
        </div>
      )}

      <div className="p-5 space-y-4">
        {/* ── Row 1: icon + name + badge ── */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Icon with gradient */}
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 transition-transform duration-500"
              style={{
                background: `linear-gradient(135deg, ${project.accentFrom}, ${project.accentTo})`,
                transform: hovered ? "scale(1.12) rotate(6deg)" : undefined,
                boxShadow: hovered ? `0 0 20px ${project.accentFrom}55` : undefined,
              }}
            >
              {project.icon}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-100 truncate">{project.name}</h3>
              <p className="text-[10px] font-mono text-slate-500 mt-0.5">{project.version}</p>
            </div>
          </div>
          <Badge label={STATUS_LABEL[project.status]} dot={isRunning ? "emerald" : isReady ? "cyan" : busy ? "amber" : dot} small />
        </div>

        {/* ── Row 2: tagline ── */}
        <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">{project.description}</p>

        {/* ── Row 3: stack chips ── */}
        <div className="flex flex-wrap gap-1.5">
          {project.stack.map((t) => <Chip key={t} label={t} />)}
        </div>

        {/* ── Row 4: metrics ── */}
        <div className="flex items-center gap-4 text-[10px] font-mono text-slate-500">
          <span title="GitHub stars">★ {project.stars}</span>
          <span title="Total installs">↓ {(project.totalInstalls / 1000).toFixed(0)}k</span>
          <span
            title="Safety score"
            className={cn(
              "ml-auto px-2 py-0.5 rounded-md border text-[10px]",
              project.manifest.safetyScore >= 95
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : project.manifest.safetyScore >= 85
                ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            )}
          >
            ⬡ {project.manifest.safetyScore}/100
          </span>
        </div>

        {/* ── Row 5: install progress ── */}
        {busy && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>Installing in sandbox…</span>
              <span>{project.installPct}%</span>
            </div>
            <MiniBar pct={project.installPct} />
          </div>
        )}

        {/* ── Row 6: actions ── */}
        <div className="flex items-center gap-2 pt-1">
          {isIdle && !busy && (
            <Btn variant="primary" size="sm" onClick={onInstall} full>
              + Install in Sandbox
            </Btn>
          )}
          {busy && (
            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
              <ProgressRing pct={project.installPct} size={22} stroke={2.5} color="#22d3ee" />
              <span>{project.installPct}% complete</span>
            </div>
          )}
          {(isReady || isRunning) && (
            <>
              {isRunning ? (
                <Btn variant="danger" size="sm" onClick={onStop}>◼ Stop</Btn>
              ) : (
                <Btn variant="primary" size="sm" onClick={onLaunch}>▶ Launch</Btn>
              )}
              <Btn variant="secondary" size="sm" onClick={onViewManifest}>Manifest</Btn>
            </>
          )}
        </div>

        {/* Running indicator stripe */}
        {isRunning && (
          <div
            className="absolute bottom-0 left-0 right-0 h-0.5 rounded-b-2xl"
            style={{ background: `linear-gradient(90deg, ${project.accentFrom}, ${project.accentTo})` }}
          />
        )}
      </div>
    </Panel>
  );
}
