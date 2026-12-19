// ─── NEXUS v25 · Manifest Drawer ─────────────────────────────────────────────
import { useEffect } from "react";
import type { Project } from "../types";
import { Panel, Btn, Badge } from "./Primitives";

const STEP_ICONS: Record<string, string> = {
  clone:  "⬡", venv: "⬡", pip: "↓", npm: "↓",
  build:  "⚙", docker: "◎", env: "⟁", run: "▶",
};

interface Props { project: Project; onClose: () => void; onInstall: () => void; }

export function ManifestDrawer({ project, onClose, onInstall }: Props) {
  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const m = project.manifest;
  const isInstalled = project.status !== "idle";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: "rgba(2,6,16,0.75)", backdropFilter: "blur(12px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <Panel glow="cyan" className="p-0">
          {/* Header */}
          <div className="sticky top-0 z-10 px-6 py-4 bg-slate-950/95 border-b border-white/5 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-base shrink-0"
                  style={{ background: `linear-gradient(135deg, ${project.accentFrom}, ${project.accentTo})` }}
                >
                  {project.icon}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-100">{project.name} Manifest</div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">{m.schema}</div>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-7 h-7 rounded-lg bg-slate-800/60 border border-slate-700/40 flex items-center justify-center text-slate-400 hover:text-slate-200 text-xs transition-colors"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="px-6 py-5 space-y-5">
            {/* Meta */}
            <div className="grid grid-cols-2 gap-3 text-[11px] font-mono">
              {[
                { k: "source",   v: m.source.replace("https://github.com/", "gh/") },
                { k: "version",  v: m.version },
                { k: "license",  v: m.license },
                { k: "audited",  v: m.auditedBy },
                { k: "published",v: m.publishedAt },
                { k: "safety",   v: `${m.safetyScore}/100` },
              ].map(({ k, v }) => (
                <div key={k} className="bg-slate-900/60 rounded-lg p-2.5 border border-slate-800/40">
                  <div className="text-slate-600">{k}</div>
                  <div className="text-slate-300 mt-0.5 truncate">{v}</div>
                </div>
              ))}
            </div>

            {/* Isolation */}
            <div>
              <div className="text-[10px] font-mono text-slate-600 mb-2 tracking-widest">ISOLATION POLICY</div>
              <div className="flex gap-2 flex-wrap">
                <Badge label={`type: ${m.isolation.type}`} dot="cyan" small />
                <Badge label={`net: ${m.isolation.network}`} dot={m.isolation.network === "none" ? "emerald" : "amber"} small />
                <Badge label={m.isolation.scope} dot="slate" small />
              </div>
            </div>

            {/* Hashes */}
            <div>
              <div className="text-[10px] font-mono text-slate-600 mb-2 tracking-widest">CRYPTOGRAPHIC HASHES</div>
              <div className="space-y-1.5 font-mono text-[10px] bg-slate-950/70 rounded-xl p-3 border border-slate-800/40">
                <div className="flex gap-2">
                  <span className="text-violet-400 w-14 shrink-0">SHA-256</span>
                  <span className="text-emerald-400 break-all">{m.hashes.sha256}</span>
                </div>
                <div className="flex gap-2">
                  <span className="text-violet-400 w-14 shrink-0">BLAKE3</span>
                  <span className="text-cyan-400 break-all">{m.hashes.blake3}</span>
                </div>
              </div>
            </div>

            {/* Steps */}
            <div>
              <div className="text-[10px] font-mono text-slate-600 mb-2 tracking-widest">INSTALLATION SEQUENCE · {m.steps.length} STEPS</div>
              <div className="space-y-2">
                {m.steps.map((step, i) => (
                  <div
                    key={step.id}
                    className="flex gap-3 bg-slate-900/50 border border-slate-800/30 rounded-xl p-3"
                  >
                    {/* Step number */}
                    <div className="w-6 h-6 rounded-lg bg-slate-800/60 border border-slate-700/30 flex items-center justify-center text-[10px] font-mono text-slate-500 shrink-0 mt-0.5">
                      {i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-mono text-cyan-400/70 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                          {STEP_ICONS[step.type] ?? "·"} {step.type}
                        </span>
                        <span className="text-xs text-slate-300">{step.label}</span>
                      </div>
                      {step.command && (
                        <div className="text-[10px] font-mono text-slate-500 bg-slate-950/60 rounded-lg px-2 py-1.5 break-all border border-slate-800/30 mt-1">
                          $ {step.command}
                        </div>
                      )}
                      {step.config && (
                        <div className="text-[10px] font-mono text-amber-400/70 bg-amber-500/5 rounded-lg px-2 py-1.5 break-all border border-amber-500/10 mt-1">
                          {JSON.stringify(step.config, null, 2)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* CTA */}
            <div className="flex gap-2 pt-1">
              <Btn variant="ghost" size="sm" onClick={onClose}>Close</Btn>
              <Btn
                variant={isInstalled ? "secondary" : "primary"}
                size="sm"
                onClick={() => { if (!isInstalled) { onInstall(); onClose(); } }}
                disabled={isInstalled}
              >
                {isInstalled ? "✓ Already in sandbox" : "▶ Execute manifest"}
              </Btn>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
