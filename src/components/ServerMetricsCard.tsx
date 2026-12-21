import { Activity, Loader2 } from "lucide-react";

/**
 * ServerMetricsCard — métricas REALES del servidor (Fase 2: nada simulado).
 * Presentacional: el polling vive en App (el export de archivo usa las métricas).
 */
interface ServerMetricsCardProps {
  theme: string;
  metrics: Record<string, unknown>;
  isThinking: boolean;
  isGeneratingDiagnostics: boolean;
  onGenerateDiagnostics: () => void;
}

export function formatUptime(s?: unknown): string {
  const n = typeof s === "number" ? s : 0;
  if (n >= 3600) return `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`;
  if (n >= 60) return `${Math.floor(n / 60)}m ${Math.floor(n % 60)}s`;
  return `${n}s`;
}

export default function ServerMetricsCard({
  theme,
  metrics,
  isThinking,
  isGeneratingDiagnostics,
  onGenerateDiagnostics,
}: ServerMetricsCardProps) {
  return (
    <div className={`transition-all duration-350 border p-5 rounded-xl space-y-4 ${theme === "light" ? "bg-white border-zinc-200 shadow-sm" : "bg-slate-900/50 border-slate-800"}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-bold text-orange-500 uppercase tracking-wider flex items-center gap-1.5 font-mono">
          <span className="w-2.5 h-1.5 rounded inline-block bg-emerald-500 animate-pulse" />
          Server Metrics — Real
        </h3>
        <button
          onClick={onGenerateDiagnostics}
          disabled={isGeneratingDiagnostics || isThinking}
          className={`text-[10px] font-mono uppercase border rounded px-2.5 py-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5 transition-all ${theme === "light" ? "bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-600 hover:text-white" : "bg-orange-950/20 text-orange-400 border-orange-500/20 hover:bg-orange-600 hover:text-white"}`}
          title="Informe de diagnóstico con métricas reales del servidor"
        >
          {isGeneratingDiagnostics ? (
            <>
              <Loader2 size={11} className="animate-spin text-orange-500" />
              Diagnostics...
            </>
          ) : (
            <>
              <Activity size={11} className="text-orange-500" />
              Generate Diagnostics Report
            </>
          )}
        </button>
      </div>
      <div className={`grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-mono ${theme === "light" ? "text-zinc-600" : "text-slate-400"}`}>
        <div>Runtime: <span className="font-bold">{String(metrics.os ?? "—")}</span></div>
        <div>Node: <span className="font-bold">{String(metrics.nodeVersion ?? "—")}</span></div>
        <div>Heap: <span className="font-bold">{String(metrics.memoryHeapUsed ?? "—")}</span></div>
        <div>Uptime: <span className="font-bold">{formatUptime(metrics.uptimeSeconds)}</span></div>
        <div>Scratchpads: <span className="font-bold">{String(metrics.scratchpadCount ?? "—")}</span></div>
        <div>Logs auditados: <span className="font-bold">{String(metrics.activeLogsCount ?? "—")}</span></div>
      </div>
      <p className={`text-[10px] leading-relaxed ${theme === "light" ? "text-zinc-500" : "text-zinc-500"}`}>
        Integraciones del servidor: {String(metrics.integrations ?? "—")}. Sin telemetría simulada: si una métrica no puede medirse, no se muestra.
      </p>
    </div>
  );
}
