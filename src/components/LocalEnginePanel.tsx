import React, { useState, useEffect } from "react";
import {
  Play,
  StopCircle,
  Download,
  Database,
  RefreshCw,
  Loader2,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Info,
  Mic,
} from "lucide-react";

interface EngineStatus {
  running: boolean;
  port: number;
  baseUrl: string;
  binPath: string;
  binaryExists: boolean;
  modelPath?: string;
  loraPath?: string;
  pid?: number;
}

interface CachedModel {
  name: string;
  sizeBytes: number;
  path: string;
}

export default function LocalEnginePanel({ theme = "dark" }: { theme?: "dark" | "light" }) {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [cachedModels, setCachedModels] = useState<CachedModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);
  const [modelPath, setModelPath] = useState("");
  const [loraPath, setLoraPath] = useState("");
  const [manifestUrl, setManifestUrl] = useState("");
  const [autostartLoading, setAutostartLoading] = useState(false);

  const clearMessage = () => setTimeout(() => setMessage(null), 4000);

  const showMessage = (text: string, type: "success" | "error" | "info" = "info") => {
    setMessage({ text, type });
    clearMessage();
  };

  const fetchStatus = async () => {
    try {
      const res = await fetch("/api/engine/status");
      if (res.ok) {
        setStatus(await res.json());
      }
    } catch {
      // Silencio elegante
    }
  };

  const fetchCachedModels = async () => {
    try {
      const res = await fetch("/api/models/cache");
      if (res.ok) {
        const data = await res.json();
        setCachedModels(data.models || []);
      }
    } catch {
      // Silencio elegante
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchCachedModels();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleStart = async () => {
    if (!modelPath.trim()) {
      showMessage("Ingrese la ruta del modelo .gguf", "error");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/engine/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelPath: modelPath.trim(), loraPath: loraPath.trim() || undefined }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
        showMessage(`Motor local iniciado en ${data.baseUrl}`, "success");
        fetchCachedModels();
      } else {
        const err = await res.json();
        showMessage(err.error || "Fallo al iniciar el motor", "error");
      }
    } catch (err: any) {
      showMessage(err.message || "Error de conexión", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleAutostart = async () => {
    if (!manifestUrl.trim()) {
      showMessage("Ingrese la URL del manifest.json", "error");
      return;
    }
    setAutostartLoading(true);
    try {
      const res = await fetch("/api/engine/autostart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manifestUrl: manifestUrl.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
        showMessage(`Autostart completo: ${data.modelPath}`, "success");
        fetchCachedModels();
      } else {
        const err = await res.json();
        showMessage(err.error || "Fallo en autostart", "error");
      }
    } catch (err: any) {
      showMessage(err.message || "Error de conexión", "error");
    } finally {
      setAutostartLoading(false);
    }
  };

  const handleStop = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/engine/stop", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
        showMessage("Motor local detenido", "info");
      } else {
        showMessage("Fallo al detener el motor", "error");
      }
    } catch (err: any) {
      showMessage(err.message || "Error de conexión", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (url: string, filename: string, sha256?: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/models/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, filename, sha256 }),
      });
      if (res.ok) {
        const data = await res.json();
        showMessage(`Descargado: ${data.filePath}`, "success");
        fetchCachedModels();
      } else {
        const err = await res.json();
        showMessage(err.error || "Fallo en descarga", "error");
      }
    } catch (err: any) {
      showMessage(err.message || "Error de conexión", "error");
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const themeClasses = theme === "light" ? "bg-white border-zinc-200 text-zinc-900" : "bg-slate-900 border-slate-800/80 text-slate-100";
  const inputClasses = theme === "light" ? "bg-white border-zinc-300 text-zinc-900" : "bg-slate-950 border-slate-800 text-slate-100";
  const btnPrimary = theme === "light" ? "bg-emerald-600 hover:bg-emerald-500 text-white" : "bg-orange-600 hover:bg-orange-500 text-white";
  const btnDanger = theme === "light" ? "bg-rose-600 hover:bg-rose-500 text-white" : "bg-rose-600 hover:bg-rose-500 text-white";
  const btnOutline = theme === "light" ? "bg-zinc-100 border-zinc-200 text-zinc-800" : "bg-slate-950 border-slate-800 text-slate-400";

  return (
    <div className={`transition-all duration-350 rounded-2xl p-6 shadow-2xl border flex flex-col gap-5 relative overflow-hidden ${themeClasses}`}>
      {/* Header */ }
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Database className="w-6 h-6 text-orange-500" />
            <h3 className="font-bold font-sans text-lg">Motor Local Aglaia</h3>
            {status?.running && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                ● Ejecutándose en puerto {status.port}
              </span>
            )}
          </div>
          <p className="text-xs font-sans leading-relaxed text-slate-500 dark:text-slate-400">
            Motor de inferencia local embebido (llama-server). Sin Ollama, sin APIs externas, sin dependencias de terceros.
          </p>
        </div>
        <button
          onClick={() => {
            fetchStatus();
            fetchCachedModels();
            showMessage("Estado actualizado", "info");
          }}
          className="text-xs font-mono flex items-center gap-1 cursor-pointer transition-colors"
        >
          <RefreshCw size={12} /> Refrescar
        </button>
      </div>

      {/* Status Banner */ }
      {status && (
        <div
          className={`rounded-lg p-3 flex items-start gap-3 border transition-colors ${
            status.running
              ? theme === "light"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : theme === "light"
              ? "bg-zinc-100 border-zinc-200 text-zinc-700"
              : "bg-slate-950 border-slate-800 text-slate-400"
          }`}
        >
          <div className={`flex items-center gap-1 mt-0.5 ${
            status.running ? "text-emerald-500" : "text-slate-500"
          }`}>
            {status.running ? <CheckCircle size={14} /> : <XCircle size={14} />}
          </div>
          <div className="text-xs font-mono leading-relaxed">
            <div>
              <span className="font-semibold">{status.running ? "ACTIVO" : "DETENIDO"}</span>{" "}
              {status.running ? `· ${status.baseUrl}` : ""}
              {status.pid ? `· PID: ${status.pid}` : ""}
            </div>
            <div className="mt-1">
              Binario: <span className="break-all">{status.binaryExists ? "Encontrado" : "No encontrado"}</span>
            </div>
            {status.modelPath && (
              <div className="mt-1">
                Modelo: <span className="break-all">{status.modelPath}</span>
              </div>
            )}
            {status.loraPath && (
              <div className="mt-1">
                LoRA: <span className="break-all">{status.loraPath}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {!status && (
        <div className={`rounded-lg p-3 flex items-start gap-3 border transition-colors ${theme === "light" ? "bg-zinc-100 border-zinc-200" : "bg-slate-950 border-slate-800"}`}>
          <Info size={16} className="text-slate-500 mt-0.5" />
          <div className="text-xs font-mono leading-relaxed text-slate-500">
            Estado del motor no disponible. Verifique que el servidor esté en ejecución.
          </div>
        </div>
      )}

      {/* Actions */ }
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={handleStart}
          disabled={loading || (status?.running)}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold font-mono border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
            loading || status?.running
              ? btnOutline
              : btnPrimary
          }`}
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
          {status?.running ? "Ya ejecutándose" : "Iniciar Motor"}
        </button>

        <button
          onClick={handleStop}
          disabled={loading || !status?.running}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold font-mono border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
            loading || !status?.running ? btnOutline : btnDanger
          }`}
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <StopCircle size={14} />}
          Detener Motor
        </button>

        <button
          onClick={handleAutostart}
          disabled={autostartLoading}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold font-mono border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
            autostartLoading ? btnOutline : btnPrimary
          }`}
        >
          {autostartLoading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          Autostart desde Manifest
        </button>

        <button
          onClick={fetchCachedModels}
          disabled={loading}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold font-mono border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${btnOutline}`}
        >
          <RefreshCw size={14} />
          Refrescar Caché
        </button>
      </div>

      {/* Manual Start Form */ }
      <div className={`border rounded-lg p-4 transition-colors ${
        theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-slate-950 border-slate-800"
      }`}>
        <h4 className="font-mono text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-2">
          <Play size={12} className="text-orange-500" /> Inicio Manual
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] uppercase font-mono tracking-wider block mb-1">Ruta del modelo (.gguf)</label>
            <input
              type="text"
              value={modelPath}
              onChange={(e) => setModelPath(e.target.value)}
              placeholder="./models/llama-3.2-1b-instruct-q4_k_m.gguf"
              className={`w-full rounded-lg py-2 px-3 outline-none text-xs font-mono border transition-all ${inputClasses}`}
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono tracking-wider block mb-1">Ruta LoRA (opcional)</label>
            <input
              type="text"
              value={loraPath}
              onChange={(e) => setLoraPath(e.target.value)}
              placeholder="./models/adapter.lora"
              className={`w-full rounded-lg py-2 px-3 outline-none text-xs font-mono border transition-all ${inputClasses}`}
            />
          </div>
        </div>
      </div>

      {/* Autostart Form */ }
      <div className={`border rounded-lg p-4 transition-colors ${
        theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-slate-950 border-slate-800"
      }`}>
        <h4 className="font-mono text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-2">
          <Download size={12} className="text-yellow-500" /> Autodownload + Autostart desde Manifest
        </h4>
        <p className="text-[10px] font-sans mb-3 leading-relaxed">
          Ingrese la URL de un manifest.json (Hugging Face, Cloudflare R2, GitHub Releases). El motor descargará el modelo, verificará su SHA-256 y lo iniciará automáticamente.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] uppercase font-mono tracking-wider block mb-1">URL del manifest</label>
            <input
              type="text"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://tu-storage.com/manifest.json"
              className={`w-full rounded-lg py-2 px-3 outline-none text-xs font-mono border transition-all ${inputClasses}`}
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={handleAutostart}
              disabled={autostartLoading}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold font-mono border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                autostartLoading ? btnOutline : btnPrimary
              }`}
            >
              {autostartLoading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Autostart
            </button>
          </div>
        </div>
      </div>

      {/* Cached Models */ }
      <div className={`border rounded-lg p-4 transition-colors ${
        theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-slate-950 border-slate-800"
      }`}>
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-mono text-xs font-bold uppercase tracking-wider">
            <Database size={12} className="text-slate-500" /> Modelos en Caché
          </h4>
          <span className="text-[10px] font-mono">{cachedModels.length} modelo(s)</span>
        </div>
        {cachedModels.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-xs font-mono text-slate-500">
              No hay modelos descargados aún. Use Autostart o descargue uno manualmente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b">
                  <th className="text-[10px] uppercase font-mono text-slate-500 pb-2">Nombre</th>
                  <th className="text-[10px] uppercase font-mono text-slate-500 pb-2">Tamaño</th>
                  <th className="text-[10px] uppercase font-mono text-slate-500 pb-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {cachedModels.map((m) => (
                  <tr key={m.name} className="border-b last:border-0">
                    <td className="text-xs font-mono py-2 break-all">{m.name}</td>
                    <td className="text-xs font-mono py-2">{formatBytes(m.sizeBytes)}</td>
                    <td className="text-xs font-mono py-2 text-right">
                      {status?.running ? (
                        <button
                          onClick={() => showMessage("Use /api/chat para consultar este modelo", "info")}
                          className="text-xs text-yellow-500 hover:text-yellow-400 underline cursor-pointer"
                        >
                          Listo
                        </button>
                      ) : (
                        <button
                          onClick={() => showMessage("Inicie el motor primero", "error")}
                          className="text-xs text-slate-500 underline cursor-not-allowed"
                        >
                          Inicie el motor
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Toast Message */ }
      {message && (
        <div
          className={`fixed bottom-4 right-4 rounded-lg px-4 py-3 shadow-xl border flex items-start gap-3 z-50 animate-slideIn transition-colors ${
            message.type === "success"
              ? theme === "light"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : message.type === "error"
              ? theme === "light"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-rose-500/10 border-rose-500/20 text-rose-400"
              : theme === "light"
              ? "bg-zinc-100 border-zinc-200 text-zinc-800"
              : "bg-slate-950 border-slate-800 text-slate-400"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle size={16} className="mt-0.5" />
          ) : message.type === "error" ? (
            <XCircle size={16} className="mt-0.5" />
          ) : (
            <Info size={16} className="mt-0.5" />
          )}
          <div className="text-xs font-mono leading-relaxed">{message.text}</div>
        </div>
      )}
    </div>
  );
}
