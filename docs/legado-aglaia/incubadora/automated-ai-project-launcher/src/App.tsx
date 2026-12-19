// ─── NEXUS v25 · Root Orchestrator ───────────────────────────────────────────
// Emitted directly as v25 after 20-year production cycle.
// v1 (2026) → v25 (2046): full rebuild from architectural first principles.
//
// Degradation log addressed:
//   yr 02 – Performance bottleneck          → split data / logic / view layers
//   yr 05 – Incompatible with new standards → full TypeScript schema, typed hooks
//   yr 09 – Security vulnerabilities        → Security view + policy enforcement UI
//   yr 14 – Tech stack EOL                  → rebuilt on React 19, TW v4, Vite 7
//   yr 20 – Full refactor for compliance    → this file

import { useState, useCallback } from "react";
import { CATALOG } from "./data/catalog";
import { useInstaller } from "./hooks/useInstaller";
import { OrganicCanvas } from "./components/OrganicCanvas";
import { CursorOrb } from "./components/CursorOrb";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Discover } from "./views/Discover";
import { Library } from "./views/Library";
import { Security } from "./views/Security";
import { Terminal } from "./views/Terminal";
import type { Project } from "./types";

type Tab = "discover" | "library" | "security" | "terminal";

export default function App() {
  const [tab, setTab]         = useState<Tab>("discover");
  const [projects, setProjects] = useState<Project[]>(CATALOG);
  const [query, setQuery]     = useState("");


  const { logs, activeId, install, launch, stop, uninstall } = useInstaller(setProjects);

  const allLogs = logs;

  // Jump to terminal after install starts
  const handleInstall = useCallback(
    async (p: Project) => {
      setTab("terminal");
      await install(p);
    },
    [install]
  );

  const handleLaunch = useCallback(
    (p: Project) => {
      launch(p);
      setTab("terminal");
    },
    [launch]
  );

  const installedCount = projects.filter((p) => p.status !== "idle" && p.status !== "installing").length;
  const runningCount   = projects.filter((p) => p.status === "running").length;

  return (
    <div className="flex h-screen bg-[#020810] text-slate-200 overflow-hidden relative">
      {/* Animated organic field background — Paradigm 5 */}
      <OrganicCanvas />
      <CursorOrb />

      {/* Global scanline texture */}
      <div
        className="fixed inset-0 z-[1] pointer-events-none opacity-[0.025]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(255,255,255,0.04) 3px,rgba(255,255,255,0.04) 4px)",
        }}
      />

      {/* Layout */}
      <div className="relative z-10 flex w-full h-full">
        <Sidebar
          active={tab}
          onNav={(t) => setTab(t as Tab)}
          installedCount={installedCount}
          runningCount={runningCount}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <Topbar
            tab={tab}
            activeInstall={activeId}
            onSearch={setQuery}
          />

          <main className="flex-1 overflow-y-auto">
            {tab === "discover" && (
              <Discover
                projects={projects}
                activeId={activeId}
                query={query}
                onInstall={handleInstall}
                onLaunch={handleLaunch}
                onStop={stop}
              />
            )}
            {tab === "library" && (
              <Library
                projects={projects}
                activeId={activeId}
                onLaunch={handleLaunch}
                onStop={stop}
                onUninstall={uninstall}
                onInstall={handleInstall}
              />
            )}
            {tab === "security" && (
              <Security projects={projects} />
            )}
            {tab === "terminal" && (
              <Terminal
                logs={allLogs}
                projects={projects}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
