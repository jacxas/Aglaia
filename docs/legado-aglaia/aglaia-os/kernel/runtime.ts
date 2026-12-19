// AGLAIA OS — Runtime v2 (Sprint 3)
// UNICO punto de entrada al Kernel. Nada llama directamente a ExecutionEngine/PermissionEngine/Planner.
//
// UI -> Runtime -> MissionCompiler -> ExecutionEngine -> PermissionEngine -> ToolRegistry -> Tauri Bridge -> Rust
//
// Metodos: execute, pause, resume, cancel, rollback, dryRun, estimate, observe

import { ExecutionEngine, type KernelEvent } from "./execution-engine";
import { Planner } from "./planner";
import { globalMissionCompiler, type CompilationResult } from "./mission-compiler";
import { globalToolRegistryV2 } from "./tool-registry.v2";
import { globalPermissionEngine } from "./permission-engine";
import { globalEventBus } from "./event-bus";
import { globalAuditLedger } from "./audit-ledger";

export interface RuntimeState {
  status: "idle" | "running" | "waiting_permission" | "completed" | "halted";
  currentGoal: string | null;
  events: KernelEvent[];
  planSteps: Array<{
    stepNumber: number;
    toolId: string;
    toolName: string;
    status: string;
    observation?: unknown;
  }>;
}

export class Runtime {
  private engine: ExecutionEngine;
  private state: RuntimeState = {
    status: "idle",
    currentGoal: null,
    events: [],
    planSteps: [],
  };
  private stateSubscribers = new Set<(state: RuntimeState) => void>();

  constructor() {
    const planner = new Planner(globalToolRegistryV2);
    this.engine = new ExecutionEngine(globalToolRegistryV2, globalPermissionEngine, planner);

    this.engine.subscribe((evt: KernelEvent) => {
      this.state.events = [evt, ...this.state.events].slice(0, 100);

      switch (evt.type) {
        case "execution_started":
          this.state.status = "running";
          this.state.planSteps = [];
          globalAuditLedger.append("RUNTIME_EXECUTION_STARTED", {
            planId: evt.planId,
            goal: evt.userGoal,
          });
          break;

        case "step_executing":
          this.state.planSteps.push({
            stepNumber: evt.stepIndex + 1,
            toolId: evt.toolId,
            toolName: evt.toolName,
            status: "EXECUTING",
          });
          break;

        case "step_completed":
          if (this.state.planSteps[evt.stepIndex]) {
            this.state.planSteps[evt.stepIndex].status = "COMPLETED";
            this.state.planSteps[evt.stepIndex].observation = evt.observation;
          }
          break;

        case "step_failed":
          if (this.state.planSteps[evt.stepIndex]) {
            this.state.planSteps[evt.stepIndex].status = "FAILED";
          }
          break;

        case "task_finished":
          this.state.status = "completed";
          globalAuditLedger.append("RUNTIME_EXECUTION_COMPLETED", {
            planId: evt.planId,
            status: evt.finalStatus,
          });
          break;

        case "task_halted":
          this.state.status = "halted";
          break;

        case "permission_required":
          this.state.status = "waiting_permission";
          break;

        case "permission_granted":
          this.state.status = "running";
          break;
      }

      this.notifyState();
    });
  }

  /** Ejecuta un goal del usuario a traves del Mission Compiler. */
  async execute(goal: string): Promise<void> {
    this.state.currentGoal = goal;
    this.state.events = [];
    this.state.planSteps = [];
    this.state.status = "running";
    this.notifyState();

    // ─── Compilar mision ───
    const compilation = globalMissionCompiler.compile(goal);
    if (!compilation.manifest || !compilation.manifest.valid) {
      this.state.status = "halted";
      globalEventBus.emit("mission.compilation_failed" as any, {
        goal,
        errors: compilation.errors,
      }, "Runtime");
      this.notifyState();
      return;
    }

    globalEventBus.emit("mission.compiled" as any, compilation.manifest, "Runtime");
    globalAuditLedger.append("RUNTIME_MISSION_COMPILED", {
      missionId: compilation.manifest.missionId,
      goal,
      trustScore: compilation.manifest.trustScore,
      steps: compilation.manifest.totalSteps,
      compilationTimeMs: compilation.compilationTimeMs,
    });

    globalEventBus.emit("runtime.goal_submitted" as any, { goal }, "Runtime");
    await this.engine.startExecution(goal);
  }

  /** Dry Run: compila sin ejecutar. */
  dryRun(goal: string): CompilationResult {
    return globalMissionCompiler.compile(goal);
  }

  /** Estima tiempo y recursos sin ejecutar. */
  estimate(goal: string): { estimatedTimeMs: number; steps: number; trustScore: number } | null {
    const result = this.dryRun(goal);
    if (!result.manifest) return null;
    return {
      estimatedTimeMs: result.manifest.estimatedTimeMs,
      steps: result.manifest.totalSteps,
      trustScore: result.manifest.trustScore,
    };
  }

  /** Pausa la ejecucion actual. */
  pause(): void {
    if (this.engine.currentPlan) {
      this.engine.currentPlan.status = "HALTED";
      this.state.status = "halted";
      globalEventBus.emit("runtime.paused" as any, {}, "Runtime");
      this.notifyState();
    }
  }

  /** Intenta rollback del ultimo punto. */
  async rollback(): Promise<void> {
    // Delegado al RollbackEngine via ExecutionEngine
    globalEventBus.emit("runtime.rollback_requested" as any, {}, "Runtime");
    // En una implementacion completa, se coordinaria con RollbackEngine
    this.notifyState();
  }

  /** Aprueba el permiso pendiente. */
  approvePermission(): void {
    this.engine.grantPendingPermission();
    this.notifyState();
  }

  /** Rechaza el permiso pendiente. */
  denyPermission(): void {
    this.engine.denyPendingPermission();
    this.notifyState();
  }

  /** Suscribe la UI a cambios de estado. */
  subscribe(cb: (state: RuntimeState) => void): () => void {
    this.stateSubscribers.add(cb);
    return () => this.stateSubscribers.delete(cb);
  }

  getState(): RuntimeState {
    return { ...this.state, events: [...this.state.events], planSteps: [...this.state.planSteps] };
  }

  getEngine(): ExecutionEngine {
    return this.engine;
  }

  private notifyState(): void {
    const snapshot = this.getState();
    this.stateSubscribers.forEach(cb => { try { cb(snapshot); } catch {} });
  }
}

export const globalRuntime = new Runtime();
