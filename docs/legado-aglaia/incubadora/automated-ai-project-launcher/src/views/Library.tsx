// ─── NEXUS v25 · Library View ─────────────────────────────────────────────────
import { useState } from "react";
import type { Project } from "../types";
import { Panel, Btn, Badge, MiniBar, SectionHead } from "../components/Primitives";
import { ManifestDrawer } from "../components/ManifestDrawer";
import { cn } from "../utils/cn";

interface Props {
  projects: Project[];
  onLaunch: (p: Project) => void;
  onStop: (p: Project) => void;
  onUninstall: (p: Project) => void;
  onInstall: (p: Project) => void;
  activeId: string | null;
}

function SandboxCard({ p, onLaunch, onStop, onUninstall, onManifest }: {
  p: Project;
  onLaunch: () => void;
  onStop: () => void;
  onUninstall: () => void;
  onManifest: () => void;
}) {
  const isRunning = p.status === "running";

  return (
    <Panel
      glow={isRunning ? "emerald" : "none"}
      className={cn("transition-all duration-300", isRunning && "ring-1 ring-emerald-500/20")}
    >
      {isRunning && (
        <div
          className="absolute left-0 inset-y-0 w-0.5 rounded-l-2xl"
          style={{ background: `linear-gradient(180deg, ${p.accentFrom}, ${p.accentTo})` }}
        />
      )}
      <div className="p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0"
              style={{ background: `linear-gradient(135deg, ${p.accentFrom}, ${p.accentTo})` }}
            >
              {p.icon}
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">{p.name}</div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">{p.version}</div>
            </div>
          </div>
          <Badge
            label={isRunning ? "Running" : "Ready"}
            dot={isRunning ? "emerald" : "cyan"}
            small
          />
        </div>

        {/* Sandbox path */}
        <div className="font-mono text-[10px] bg-slate-950/60 rounded-lg px-3 py-2 border border-slate-800/30 text-slate-400 truncate">
          {p.manifest.isolation.scope}
        </div>

        {/* Isolation info */}
        <div className="grid grid-cols-3 gap-2 text-[10px] font-mono">
          {[
            { k: "Type",    v: p.manifest.isolation.type },
            { k: "Network", v: p.manifest.isolation.network },
            { k: "Port",    v: `:${p.port}` },
          ].map(({ k, v }) => (
            <div key={k} className="bg-slate-900/40 rounded-lg p-2 border border-slate-800/20 text-center">
              <div className="text-slate-600">{k}</div>
              <div className="text-slate-300 mt-0.5">{v}</div>
            </div>
          ))}
        </div>

        {/* Safety bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>Safety score</span><span>{p.manifest.safetyScore}/100</span>
          </div>
          <MiniBar
            pct={p.manifest.safetyScore}
            color={p.manifest.safetyScore >= 95 ? "from-emerald-500 to-cyan-500" : "from-cyan-500 to-violet-500"}
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {isRunning ? (
            <Btn variant="danger" size="sm" onClick={onStop}>◼ Stop</Btn>
          ) : (
            <Btn variant="primary" size="sm" onClick={onLaunch}>▶ Launch</Btn>
          )}
          <Btn variant="secondary" size="sm" onClick={onManifest}>Manifest</Btn>
          <Btn variant="ghost" size="sm" onClick={onUninstall} className="ml-auto text-slate-600 hover:text-rose-400">
            🗑
          </Btn>
        </div>
      </div>
    </Panel>
  );
}

export function Library({ projects, onLaunch, onStop, onUninstall, onInstall }: Props) {
  const [manifest, setManifest] = useState<Project | null>(null);
  const active = projects.filter((p) => p.status !== "idle" && p.status !== "installing");
  const installing = projects.filter((p) => p.status === "installing");
  const running = active.filter((p) => p.status === "running");

  return (
    <>
      <div className="p-8 max-w-[1400px] mx-auto">
        <SectionHead
          title="Your Library"
          sub="All projects run in isolated sandboxes. Zero system-level modifications."
          action={
            <div className="flex gap-2">
              <Badge label={`${active.length} installed`} dot="cyan" />
              {running.length > 0 && <Badge label={`${running.length} live`} dot="emerald" />}
            </div>
          }
        />

        {/* Installing queue */}
        {installing.length > 0 && (
          <div className="mb-6">
            <div className="text-[10px] font-mono text-slate-600 tracking-widest mb-3">INSTALLING</div>
            <Panel className="p-4 space-y-3">
              {installing.map((p) => (
                <div key={p.id} className="flex items-center gap-3">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0"
                    style={{ background: `linear-gradient(135deg, ${p.accentFrom}, ${p.accentTo})` }}
                  >
                    {p.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                      <span>{p.name}</span><span>{p.installPct}%</span>
                    </div>
                    <MiniBar pct={p.installPct} />
                  </div>
                </div>
              ))}
            </Panel>
          </div>
        )}

        {/* Installed grid */}
        {active.length === 0 && installing.length === 0 ? (
          <Panel className="flex flex-col items-center justify-center py-24 text-slate-700">
            <div className="text-5xl mb-4 opacity-20">◈</div>
            <div className="text-sm font-medium text-slate-600 mb-1">No nodes installed yet</div>
            <div className="text-xs text-slate-700">Head to Discover to add your first project</div>
          </Panel>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {active.map((p) => (
              <SandboxCard
                key={p.id}
                p={p}
                onLaunch={() => onLaunch(p)}
                onStop={() => onStop(p)}
                onUninstall={() => onUninstall(p)}
                onManifest={() => setManifest(p)}
              />
            ))}
          </div>
        )}
      </div>

      {manifest && (
        <ManifestDrawer
          project={manifest}
          onClose={() => setManifest(null)}
          onInstall={() => onInstall(manifest)}
        />
      )}
    </>
  );
}
