import { useCallback, useEffect, useRef, useState } from "react";

/**
 * KernelDashboard — panel de comando del KERNEL REAL (Fase 4).
 * Una sola fuente: GET /api/dashboard — datos 100% reales (Audit Ledger,
 * Trust Engine, registry, infraestructura). Nada simulado; si una métrica
 * no puede medirse, muestra "—" o 0.
 */

interface MissionRecent {
  missionId: string;
  goal: string;
  status: string;
  durationMs: number;
  timestamp: number;
}

interface DashboardSnapshot {
  version: string;
  node: string;
  uptimeSeconds: number;
  kernel: {
    orb: { state?: string; material?: string };
    audit: { blocks: number; latestHash: string; verify: { valid: boolean } };
  };
  missions: { completed: number; halted: number; failed: number; total: number; recent: MissionRecent[] };
  trust: { topTools: Array<{ toolId: string; calls: number; successes: number; failures: number; avgTimeMs: number }> };
  tools: { total: number; byAgent: Record<string, number> };
  llm: { provider: string; model: string; configured: boolean };
  telegram: { enabled: boolean };
  engine: Record<string, unknown>;
  database: Record<string, unknown>;
  healers: { enabled: boolean; codeHeal: boolean; businessHeal: boolean };
}

interface KernelDashboardProps {
  theme: string;
}

const MISSION_BADGE: Record<string, string> = {
  completed: "border-emerald-500/40 text-emerald-500 bg-emerald-500/10",
  halted: "border-amber-500/40 text-amber-500 bg-amber-500/10",
  failed: "border-rose-500/40 text-rose-500 bg-rose-500/10",
};

function fmtUptime(s: number): string {
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}

function fmtBytes(n: unknown): string {
  const num = typeof n === "number" ? n : NaN;
  if (!Number.isFinite(num)) return "—";
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${num} B`;
}

export default function KernelDashboard({ theme }: KernelDashboardProps) {
  const [snap, setSnap] = useState<DashboardSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const load = useCallback(() => {
    const req = ++reqId.current;
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: DashboardSnapshot) => {
        if (req !== reqId.current) return;
        setSnap(d);
        setError(null);
      })
      .catch((err) => {
        if (req !== reqId.current) return;
        setError(err?.message || "No se pudo leer /api/dashboard.");
      });
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  const isLight = theme === "light";
  const card = isLight ? "bg-white/70 border-zinc-200 text-zinc-900" : "bg-zinc-900/60 border-white/10 text-slate-100";
  const muted = isLight ? "text-zinc-500" : "text-zinc-400";
  const statBox = isLight ? "bg-zinc-50 border-zinc-200" : "bg-black/30 border-white/10";

  const dbSize = snap?.database ? (snap.database as { sizeBytes?: number }).sizeBytes : undefined;

  return (
    <div className={`rounded-2xl border p-5 space-y-4 backdrop-blur-sm transition-all ${card}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-lg">📊</span>
          <h3 className="text-lg font-bold font-display">Dashboard del Kernel — Real</h3>
          <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border border-sky-500/40 text-sky-500 bg-sky-500/10">
            datos del servidor · 20s
          </span>
        </div>
        <button onClick={load} className={`text-xs px-2 py-1 rounded-lg border transition-all ${isLight ? "bg-white border-zinc-300 text-zinc-900" : "bg-black/40 border-white/10 text-slate-100"} hover:opacity-80`}>
          ⟳ Actualizar
        </button>
      </div>

      {error && <p className="text-xs text-rose-500">⚠️ {error}</p>}
      {!snap && !error && <p className={`text-sm ${muted}`}>Leyendo el estado real del kernel…</p>}

      {snap && (
        <div className="space-y-4">
          {/* Fila 1: sistema + kernel */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className={`rounded-lg border px-3 py-2 ${statBox}`}>
              <p className={muted}>Versión</p>
              <p className="font-bold">v{snap.version} · {fmtUptime(snap.uptimeSeconds)}</p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${statBox}`}>
              <p className={muted}>Audit Ledger</p>
              <p className="font-bold">
                {snap.kernel.audit.blocks} bloques{" "}
                <span className={snap.kernel.audit.verify?.valid ? "text-emerald-500" : "text-rose-500"}>
                  {snap.kernel.audit.verify?.valid ? "✓" : "✗"}
                </span>
              </p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${statBox}`}>
              <p className={muted}>LLM</p>
              <p className="font-bold truncate">
                {snap.llm.configured ? `${snap.llm.provider} · ${snap.llm.model}` : "sin IA (heurístico)"}
              </p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${statBox}`}>
              <p className={muted}>Orbe real</p>
              <p className="font-bold capitalize">
                {(snap.kernel.orb.material ?? "—").toString()} · {(snap.kernel.orb.state ?? "—").toString()}
              </p>
            </div>
          </div>

          {/* Fila 2: misiones */}
          <div className={`rounded-lg border p-3 ${statBox}`}>
            <div className="flex items-center gap-3 flex-wrap text-xs mb-2">
              <span className={muted}>Misiones bajo el Covenant:</span>
              <span className="px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-500 bg-emerald-500/10 font-bold">
                {snap.missions.completed} completed
              </span>
              <span className="px-2 py-0.5 rounded border border-amber-500/40 text-amber-500 bg-amber-500/10 font-bold">
                {snap.missions.halted} halted
              </span>
              <span className="px-2 py-0.5 rounded border border-rose-500/40 text-rose-500 bg-rose-500/10 font-bold">
                {snap.missions.failed} failed
              </span>
              <span className={muted}>{snap.missions.total} totales</span>
            </div>
            {snap.missions.recent.length > 0 ? (
              <ul className="space-y-1">
                {snap.missions.recent.slice(0, 4).map((m) => (
                  <li key={m.missionId + m.timestamp} className="flex items-center gap-2 text-xs flex-wrap">
                    <span className={`px-1.5 py-0.5 rounded border font-semibold ${MISSION_BADGE[m.status] ?? "border-zinc-500/40 text-zinc-400"}`}>
                      {m.status}
                    </span>
                    <span className={`font-mono text-[11px] truncate max-w-[45%] ${muted}`} title={m.goal}>
                      {m.goal || m.missionId}
                    </span>
                    <span className={muted}>{m.durationMs}ms</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`text-xs ${muted}`}>Ninguna misión ejecutada todavía — lanzá una en el panel Kernel Real.</p>
            )}
          </div>

          {/* Fila 3: trust + infra */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className={`rounded-lg border p-3 ${statBox}`}>
              <p className={`text-xs uppercase tracking-widest mb-2 ${muted}`}>Confianza por herramienta (Trust real)</p>
              {snap.trust.topTools.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {snap.trust.topTools.map((t) => (
                    <li key={t.toolId} className="flex justify-between gap-2">
                      <span className="font-semibold truncate">{t.toolId}</span>
                      <span className={muted}>
                        {t.successes}✓ / {t.failures}✗ · {t.avgTimeMs}ms
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={`text-xs ${muted}`}>Sin actividad registrada todavía.</p>
              )}
            </div>
            <div className={`rounded-lg border p-3 ${statBox}`}>
              <p className={`text-xs uppercase tracking-widest mb-2 ${muted}`}>Infraestructura</p>
              <ul className="space-y-1 text-xs">
                <li className="flex justify-between">
                  <span>SQLite</span>
                  <span className="font-semibold">{fmtBytes(dbSize)}</span>
                </li>
                <li className="flex justify-between">
                  <span>Tools registradas</span>
                  <span className="font-semibold">{snap.tools.total}</span>
                </li>
                <li className="flex justify-between">
                  <span>Telegram</span>
                  <span className={`font-semibold ${snap.telegram.enabled ? "text-emerald-500" : muted}`}>
                    {snap.telegram.enabled ? "activo" : "no configurado"}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Healers</span>
                  <span className={`font-semibold ${snap.healers.enabled ? "text-emerald-500" : muted}`}>
                    {snap.healers.enabled ? `activos (code: ${snap.healers.codeHeal ? "on" : "off"})` : "deshabilitados por diseño"}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
