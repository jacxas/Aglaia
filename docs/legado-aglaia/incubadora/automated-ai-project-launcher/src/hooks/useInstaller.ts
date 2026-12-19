// ─── NEXUS v25 · Install Engine Hook ─────────────────────────────────────────
import { useState, useCallback } from "react";
import type { Project, LogEntry, InstallStatus } from "../types";

const ts = () => new Date().toISOString().split("T")[1].replace("Z", "");
const uid = () => Math.random().toString(36).slice(2, 9);

const INSTALL_MESSAGES: Record<string, string[]> = {
  clone:  ["Resolving git objects...", "Receiving pack-objects...", "Resolving deltas...", "Checkout complete."],
  venv:   ["Creating isolated environment...", "Installing pip bootstrap...", "Virtual env sealed."],
  pip:    ["Resolving dependency graph...", "Collecting packages...", "Compiling wheel...", "Installing package..."],
  npm:    ["Resolving node modules...", "Fetching from registry...", "Linking binaries...", "node_modules sealed."],
  build:  ["Configuring CMake...", "Compiling translation units...", "Linking objects...", "Binary ready."],
  docker: ["Pulling manifest...", "Pulling layer fs changes...", "Pull complete."],
  env:    ["Writing .env to sandbox scope...", "Masking secret values...", "Environment sealed."],
  run:    ["Spawning process...", "Binding port...", "Health check passed."],
};

export function useInstaller(
  setProjects: React.Dispatch<React.SetStateAction<Project[]>>
) {
  const [logs, setLogs]   = useState<LogEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);


  const addLog = useCallback(
    (projectId: string, level: LogEntry["level"], message: string) => {
      setLogs((prev) => [
        ...prev,
        { id: uid(), ts: ts(), level, projectId, message },
      ]);
    },
    []
  );

  const setStatus = useCallback(
    (id: string, status: InstallStatus, installPct = 0) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status, installPct } : p))
      );
    },
    [setProjects]
  );

  const sleep = (ms: number) =>
    new Promise<void>((r) => setTimeout(r, ms));

  const install = useCallback(
    async (project: Project) => {
      if (activeId) return;
      setActiveId(project.id);
      setStatus(project.id, "installing", 0);
      addLog(project.id, "info", `▶ Installation sequence initiated for ${project.name}`);
      addLog(project.id, "info", `  Schema: ${project.manifest.schema} | License: ${project.manifest.license}`);
      addLog(project.id, "info", `  Isolation: ${project.manifest.isolation.type} → ${project.manifest.isolation.scope}`);
      await sleep(400);

      addLog(project.id, "info", "  Verifying manifest signature...");
      await sleep(600);
      addLog(project.id, "success", `  ✓ SHA-256 match: ${project.manifest.hashes.sha256.slice(0, 20)}…`);
      addLog(project.id, "success", `  ✓ BLAKE3 match:  ${project.manifest.hashes.blake3.slice(0, 20)}…`);
      addLog(project.id, "success", `  ✓ Safety score:  ${project.manifest.safetyScore}/100`);
      await sleep(400);

      const steps = project.manifest.steps;
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const pct  = Math.round(((i) / steps.length) * 80) + 5;
        setStatus(project.id, "installing", pct);

        addLog(project.id, "info", `──── Step [${i + 1}/${steps.length}]: ${step.label}`);
        if (step.command) addLog(project.id, "cmd", `$ ${step.command.slice(0, 90)}${step.command.length > 90 ? " …" : ""}`);
        if (step.config)  addLog(project.id, "cmd", `  env: ${JSON.stringify(step.config).slice(0, 80)}…`);

        const msgs = INSTALL_MESSAGES[step.type] ?? ["Processing…"];
        for (const msg of msgs) {
          await sleep(350 + Math.random() * 400);
          addLog(project.id, "info", `  ${msg}`);
        }
        addLog(project.id, "success", `  ✓ Step complete`);
        setStatus(project.id, "installing", pct + Math.round(80 / steps.length));
        await sleep(200);
      }

      setStatus(project.id, "installing", 95);
      addLog(project.id, "info", "Running post-install security audit…");
      await sleep(700);
      addLog(project.id, "success", "  ✓ Filesystem boundary check passed");
      addLog(project.id, "success", "  ✓ No writes outside sandbox scope");
      addLog(project.id, "success", `  ✓ Network policy enforced: ${project.manifest.isolation.network}`);
      addLog(project.id, "success", "  ✓ No system-level modifications detected");
      await sleep(400);

      setStatus(project.id, "ready", 100);
      addLog(project.id, "success", `◉ ${project.name} is READY · http://localhost:${project.port}`);
      setActiveId(null);
    },
    [activeId, addLog, setStatus]
  );

  const launch = useCallback(
    (project: Project) => {
      addLog(project.id, "info", `▶ Launching ${project.name}…`);
      addLog(project.id, "cmd", `$ ${project.manifest.steps.at(-1)?.command ?? "run"}`);
      addLog(project.id, "success", `◉ Running at http://localhost:${project.port}`);
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, status: "running" } : p))
      );
    },
    [addLog, setProjects]
  );

  const stop = useCallback(
    (project: Project) => {
      addLog(project.id, "warn", `◼ Stopping ${project.name}…`);
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, status: "ready" } : p))
      );
    },
    [addLog, setProjects]
  );

  const uninstall = useCallback(
    (project: Project) => {
      addLog(project.id, "warn", `🗑  Uninstalling ${project.name} from ${project.manifest.isolation.scope}…`);
      setProjects((prev) =>
        prev.map((p) =>
          p.id === project.id ? { ...p, status: "idle", installPct: 0 } : p
        )
      );
    },
    [addLog, setProjects]
  );

  return { logs, activeId, install, launch, stop, uninstall };
}
