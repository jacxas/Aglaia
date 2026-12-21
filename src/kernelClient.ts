/**
 * kernelClient — cliente tipado del KERNEL REAL del servidor (Fase 1).
 *
 * La UI deja de hablar con el kernel de teatro del navegador para planificar y
 * ejecutar misiones contra /api/kernel/**: el planner LLM real, el guard del
 * Covenant y el Audit Ledger con hash-chain.
 *
 * Los vetos del Covenant llegan como HTTP 403 (halted) — se exponen en
 * `err.payload` para que la UI los muestre como RESULTADO de la misión,
 * no como error de red.
 */

export interface PlanStep {
  toolId: string;
  params: Record<string, unknown>;
}

export interface PlanResponse {
  source: "llm" | "fallback";
  provider: "gemini" | "openai-compatible" | "heuristic";
  steps: PlanStep[];
  error?: string;
}

export interface MissionStep {
  stepNumber: number;
  toolId: string;
  toolName: string;
  status: "PENDING" | "OK" | "FAILED" | "BLOCKED" | "UNAVAILABLE";
  observation?: unknown;
  error?: string;
  gateVerdict?: string;
  trustScore?: number | null;
  durationMs?: number;
  rollbackAvailable?: boolean;
  isDestructive?: boolean;
}

export interface MissionRunResponse {
  missionId: string;
  goal: string;
  status: "completed" | "halted" | "failed";
  steps: MissionStep[];
  pendingSteps: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  summary: string;
}

export interface KernelStatusResponse {
  orb: { state?: string; material?: string; [key: string]: unknown };
  audit: {
    blocks: number;
    latestHash: string;
    verify: { valid: boolean; [key: string]: unknown };
    recent: Array<{ index: number; eventType: string; timestamp: string; hash: string }>;
    [key: string]: unknown;
  };
  inventory?: unknown;
  [key: string]: unknown;
}

export class KernelHttpError extends Error {
  status: number;
  payload: unknown;
  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "KernelHttpError";
    this.status = status;
    this.payload = payload;
  }
}

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const payload = data as Record<string, unknown> | null;
    const msg =
      (payload && (typeof payload.summary === "string" && payload.summary
        ? payload.summary
        : typeof payload.error === "string" && payload.error ? payload.error : null)) ||
      `HTTP ${res.status}`;
    throw new KernelHttpError(msg, res.status, payload);
  }
  return data as T;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export const kernelClient = {
  /** Estado del kernel real: orbe, inventario y Audit Ledger con verificación. */
  status(): Promise<KernelStatusResponse> {
    return fetch("/api/kernel/status").then((r) => parse<KernelStatusResponse>(r));
  },

  /** Planifica un goal con el planner LLM real (fallback: Mission Compiler). */
  plan(goal: string): Promise<PlanResponse> {
    return fetch("/api/kernel/plan", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ goal }),
    }).then((r) => parse<PlanResponse>(r));
  },

  /**
   * Ejecuta una misión: o `goal` (el Mission Compiler la compila) o `steps`
   * explícitos (plan del LLM) — ambos pasan por el guard paso a paso.
   */
  execute(payload: {
    goal?: string;
    steps?: PlanStep[];
    plannedBy?: string;
    params?: Record<string, Record<string, unknown>>;
  }): Promise<MissionRunResponse> {
    return fetch("/api/kernel/mission/execute", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    }).then((r) => parse<MissionRunResponse>(r));
  },
};

export default kernelClient;
