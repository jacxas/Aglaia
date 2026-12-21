import { useCallback, useEffect, useRef, useState } from "react";
import { kernelClient, KernelHttpError } from "../kernelClient";
import type { KernelStatusResponse, PlanResponse, MissionRunResponse } from "../kernelClient";
import type { OrbeMaterial } from "./VisualOrbe";

/**
 * RealKernelPanel — Fase 1: consola del KERNEL REAL del servidor.
 *
 * · Estado del Audit Ledger (hash-chain verificada) y del orbe.
 * · Planificación con el planner LLM real (Gemini / openai-compatible),
 *   con fallback al Mission Compiler heurístico.
 * · Ejecución de misiones paso a paso bajo el Covenant: cada paso pasa por
 *   Policy → Trust/Permission → Redaction y queda auditado (MISSION_*).
 *
 * Los vetos (halted) y fallos (failed) se muestran como RESULTADOS, no como
 * errores de red: eso es el kernel ejerciendo poder, no fallando.
 */

interface RealKernelPanelProps {
  theme: string;
  /** Refleja el material del ORBE REAL del kernel (orb-router) en el orbe visual de la UI. */
  onOrbMaterial?: (material: OrbeMaterial) => void;
}

const STATUS_STYLES: Record<string, string> = {
  OK: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  FAILED: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  BLOCKED: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  UNAVAILABLE: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  PENDING: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
};

export default function RealKernelPanel({ theme, onOrbMaterial }: RealKernelPanelProps) {
  const [status, setStatus] = useState<KernelStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [goal, setGoal] = useState("");
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  // Snapshot del goal con el que se generó el plan: si el usuario edita el textarea
  // después de planificar, la ejecución sigue correspondiendo EXACTAMENTE al plan mostrado.
  const [plannedGoal, setPlannedGoal] = useState("");
  // Guard anti-respuestas viejas: solo la respuesta más reciente actualiza el estado.
  const statusReqId = useRef(0);

  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<MissionRunResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const refreshStatus = useCallback(() => {
    const req = ++statusReqId.current;
    kernelClient
      .status()
      .then((s) => {
        if (req !== statusReqId.current) return; // llegó una respuesta vieja: se ignora
        setStatus(s);
        setStatusError(null);
        // El orbe de la UI refleja el estado del ORBE REAL del kernel.
        const KNOWN: OrbeMaterial[] = ["gold_liquid", "graphite", "bronze", "opal"];
        const material = (s?.orb?.material as string) ?? "";
        if (onOrbMaterial && (KNOWN as string[]).includes(material)) {
          onOrbMaterial(material as OrbeMaterial);
        }
      })
      .catch((err) => {
        if (req !== statusReqId.current) return;
        setStatusError(err?.message || "No se pudo leer el estado del kernel.");
      });
  }, [onOrbMaterial]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handlePlan = async () => {
    if (!goal.trim() || planning) return;
    setPlanning(true);
    setPlanError(null);
    setPlan(null);
    setRunResult(null);
    try {
      const p = await kernelClient.plan(goal.trim());
      setPlan(p);
      setPlannedGoal(goal.trim());
    } catch (err) {
      setPlanError(err instanceof KernelHttpError ? err.message : err?.message || "Fallo de planificación.");
    } finally {
      setPlanning(false);
    }
  };

  const applyResult = (r: MissionRunResponse) => {
    setRunResult(r);
    setRunError(null);
    refreshStatus();
  };

  const handleRunPlanned = async () => {
    if (!plan || plan.steps.length === 0 || running) return;
    setRunning(true);
    setRunError(null);
    setRunResult(null);
    try {
      const r = await kernelClient.execute({
        goal: plannedGoal || goal.trim(),
        steps: plan.steps,
        // Atribución honesta: el fallback heurístico NO es el LLM.
        plannedBy: plan.source === "llm" ? "llm" : "manual",
      });
      applyResult(r);
    } catch (err) {
      if (err instanceof KernelHttpError && err.payload && typeof err.payload === "object" && "steps" in (err.payload as object)) {
        applyResult(err.payload as MissionRunResponse); // halted/failed: es un resultado
      } else {
        setRunError(err instanceof KernelHttpError ? err.message : err?.message || "Fallo de ejecución.");
      }
    } finally {
      setRunning(false);
    }
  };

  const handleRunDirect = async () => {
    if (!goal.trim() || running) return;
    setRunning(true);
    setRunError(null);
    setRunResult(null);
    try {
      const r = await kernelClient.execute({ goal: goal.trim(), params: {} });
      applyResult(r);
    } catch (err) {
      if (err instanceof KernelHttpError && err.payload && typeof err.payload === "object" && "steps" in (err.payload as object)) {
        applyResult(err.payload as MissionRunResponse);
      } else {
        setRunError(err instanceof KernelHttpError ? err.message : err?.message || "Fallo de ejecución.");
      }
    } finally {
      setRunning(false);
    }
  };

  const isLight = theme === "light";
  const panelCls = isLight
    ? "bg-white/70 border-zinc-200 text-zinc-900"
    : "bg-zinc-900/60 border-white/10 text-slate-100";
  const mutedCls = isLight ? "text-zinc-500" : "text-zinc-400";
  const inputCls = isLight
    ? "bg-white border-zinc-300 text-zinc-900 placeholder-zinc-400"
    : "bg-black/40 border-white/10 text-slate-100 placeholder-zinc-500";

  const audit = status?.audit;

  return (
    <div className={`rounded-2xl border p-5 space-y-4 backdrop-blur-sm transition-all ${panelCls}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-lg">🛡️</span>
          <h3 className="text-lg font-bold font-display">Kernel Real — Servidor</h3>
          <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border border-emerald-500/40 text-emerald-500 bg-emerald-500/10">
            Covenant activo
          </span>
        </div>
        <button
          onClick={refreshStatus}
          className={`text-xs px-2 py-1 rounded-lg border transition-all ${inputCls} hover:opacity-80`}
          title="Releer /api/kernel/status"
        >
          ⟳ Estado
        </button>
      </div>

      {/* Estado del Audit Ledger */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs`}>
        <div className={`rounded-lg border px-3 py-2 ${isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10"}`}>
          <p className={mutedCls}>Audit Ledger</p>
          <p className="font-bold">{audit ? `${audit.blocks} bloques` : "—"}</p>
        </div>
        <div className={`rounded-lg border px-3 py-2 ${isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10"}`}>
          <p className={mutedCls}>Cadena</p>
          <p className={`font-bold ${audit?.verify?.valid ? "text-emerald-500" : "text-rose-500"}`}>
            {audit ? (audit.verify?.valid ? "✓ válida" : "✗ corrupta") : "—"}
          </p>
        </div>
        <div className={`rounded-lg border px-3 py-2 ${isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10"}`}>
          <p className={mutedCls}>Último hash</p>
          <p className="font-mono text-[10px] truncate">{audit?.latestHash ?? "—"}</p>
        </div>
        <div className={`rounded-lg border px-3 py-2 ${isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10"}`}>
          <p className={mutedCls}>Orbe</p>
          <p className="font-bold capitalize">{(status?.orb?.material as string) ?? "—"}</p>
        </div>
      </div>
      {statusError && (
        <p className="text-xs text-rose-500">⚠️ {statusError}</p>
      )}

      {/* Consola de misiones */}
      <div className="space-y-2">
        <label className={`text-xs uppercase tracking-widest ${mutedCls}`}>
          Consola de misiones reales
        </label>
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={2}
          placeholder="Ej.: escribí una nota de acta de la corona; calculá 21*7 y guardá el resultado en una nota"
          className={`w-full rounded-lg border px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-yellow-600/50 ${inputCls}`}
        />
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={handlePlan}
            disabled={!goal.trim() || planning}
            className="text-sm px-3 py-1.5 rounded-lg border border-yellow-600/50 text-yellow-600 bg-yellow-600/10 hover:bg-yellow-600/20 disabled:opacity-40 transition-all"
          >
            {planning ? "Planificando…" : "⚡ Planificar con LLM"}
          </button>
          <button
            onClick={handleRunDirect}
            disabled={!goal.trim() || running}
            className={`text-sm px-3 py-1.5 rounded-lg border disabled:opacity-40 transition-all ${isLight ? "border-zinc-300 bg-zinc-100 hover:bg-zinc-200" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
            title="Compila el goal con el Mission Compiler y ejecuta"
          >
            {running ? "Ejecutando…" : "▶ Ejecutar directo (compilar)"}
          </button>
        </div>
      </div>

      {planError && (
        <p className="text-xs text-rose-500">⚠️ {planError}</p>
      )}

      {/* Plan generado */}
      {plan && (
        <div className={`rounded-lg border p-3 space-y-2 ${isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10"}`}>
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded-full border font-semibold uppercase tracking-wider ${
                plan.source === "llm"
                  ? "border-sky-500/40 text-sky-500 bg-sky-500/10"
                  : "border-zinc-500/40 text-zinc-400 bg-zinc-500/10"
              }`}
            >
              {plan.source === "llm" ? `LLM real · ${plan.provider}` : "fallback heurístico"}
            </span>
            {plan.error && <span className={mutedCls}>({plan.error})</span>}
            <span className={mutedCls}>{plan.steps.length} paso/s</span>
          </div>
          <ol className="space-y-1.5">
            {plan.steps.map((s, i) => (
              <li key={i} className="text-sm flex gap-2 items-start">
                <span className="font-mono text-xs mt-0.5">{i + 1}.</span>
                <span className="font-semibold">{s.toolId}</span>
                <span className={`font-mono text-[11px] truncate ${mutedCls}`}>
                  {JSON.stringify(s.params).slice(0, 90)}
                </span>
              </li>
            ))}
          </ol>
          <button
            onClick={handleRunPlanned}
            disabled={running || plan.steps.length === 0}
            className="text-sm px-3 py-1.5 rounded-lg border border-emerald-600/50 text-emerald-600 bg-emerald-600/10 hover:bg-emerald-600/20 disabled:opacity-40 transition-all"
          >
            {running ? "Ejecutando…" : "🎖️ Ejecutar misión planificada"}
          </button>
        </div>
      )}

      {runError && (
        <p className="text-xs text-rose-500">⚠️ {runError}</p>
      )}

      {/* Resultado de la misión */}
      {runResult && (
        <div className={`rounded-lg border p-3 space-y-2 ${
          runResult.status === "completed"
            ? "border-emerald-500/30 bg-emerald-500/5"
            : runResult.status === "halted"
              ? "border-amber-500/30 bg-amber-500/5"
              : "border-rose-500/30 bg-rose-500/5"
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-sm">
              {runResult.status === "completed" ? "✅" : runResult.status === "halted" ? "🛡️" : "❌"}{" "}
              Misión {runResult.status.toUpperCase()}
            </span>
            <span className={`text-xs ${mutedCls}`}>{runResult.missionId || "—"} · {runResult.durationMs}ms</span>
          </div>
          <p className={`text-xs ${mutedCls}`}>{runResult.summary}</p>
          <div className="space-y-1">
            {runResult.steps.map((s) => (
              <div key={s.stepNumber} className="flex items-center gap-2 text-xs flex-wrap">
                <span className="font-mono">{s.stepNumber}.</span>
                <span className="font-semibold">{s.toolId}</span>
                <span className={`px-1.5 py-0.5 rounded border ${STATUS_STYLES[s.status] ?? STATUS_STYLES.PENDING}`}>
                  {s.status}
                </span>
                {s.gateVerdict && <span className={mutedCls}>gate: {s.gateVerdict}</span>}
                {s.trustScore != null && <span className={mutedCls}>trust: {s.trustScore}</span>}
                {s.durationMs != null && <span className={mutedCls}>{s.durationMs}ms</span>}
                {s.error && <span className="text-rose-500 truncate max-w-full">{s.error}</span>}
              </div>
            ))}
          </div>
          {runResult.pendingSteps > 0 && (
            <p className={`text-xs ${mutedCls}`}>⏸ {runResult.pendingSteps} paso/s pendientes (misión detenida).</p>
          )}
        </div>
      )}

      <p className={`text-[10px] leading-relaxed ${mutedCls}`}>
        Cada paso pasa por el guard del kernel (Policy → Trust/Permission → Redaction) y queda
        sellado en el Audit Ledger con hash-chain. Los paneles de abajo son simulación del kernel
        de navegador; este panel habla con el servidor real.
      </p>
    </div>
  );
}
