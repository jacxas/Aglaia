// AGLAIA OS — Execution Engine v3 (Sprint 1 Runtime)
// Unificado: usa ToolRegistryV2, Trust Engine, Permission Engine.
// Plan -> Paso -> Observa -> Replanifica -> Siguiente
// Conectado a App.tsx via Runtime.

import { type ExecutionPlan, type Planner, type PlanStep } from "./planner";
import { type PermissionEngine, type PermissionEvaluation, type PermissionRequest } from "./permission-engine";
import { type ToolRegistryV2 } from "./tool-registry.v2";
import { globalTrustEngine } from "./trust-engine";

export type KernelEvent =
  | { type: "execution_started"; planId: string; userGoal: string; totalSteps: number; timestamp: Date }
  | { type: "step_executing"; stepIndex: number; toolId: string; toolName: string }
  | { type: "step_completed"; stepIndex: number; toolId: string; success: boolean; observation: unknown; ms: number }
  | { type: "step_failed"; stepIndex: number; toolId: string; error: string }
  | { type: "permission_required"; request: PermissionRequest; evaluation: PermissionEvaluation }
  | { type: "permission_granted"; requestId: string }
  | { type: "permission_denied"; requestId: string }
  | { type: "task_finished"; planId: string; finalStatus: string; durationMs: number; summary: string }
  | { type: "task_halted"; planId: string; reason: string };

export type KernelEventSubscriber = (event: KernelEvent) => void;

export class ExecutionEngine {
  private subscribers = new Set<KernelEventSubscriber>();
  public currentPlan: ExecutionPlan | null = null;
  public pendingPermissionRequest: { step: PlanStep; eval: PermissionEvaluation } | null = null;

  constructor(
    public registry: ToolRegistryV2,
    public permissionEngine: PermissionEngine,
    public planner: Planner
  ) {}

  subscribe(cb: KernelEventSubscriber): () => void {
    this.subscribers.add(cb);
    return () => this.subscribers.delete(cb);
  }

  private emit(evt: KernelEvent): void {
    this.subscribers.forEach(sub => { try { sub(evt); } catch {} });
  }

  /** Inicia ejecucion de una meta del usuario. */
  async startExecution(goal: string): Promise<ExecutionPlan> {
    const plan = this.planner.generatePlan(goal);
    this.currentPlan = plan;
    plan.status = "IN_PROGRESS";

    this.emit({
      type: "execution_started",
      planId: plan.planId,
      userGoal: goal,
      totalSteps: plan.steps.length,
      timestamp: new Date(),
    });

    this.executeNextStep();
    return plan;
  }

  /** Ejecuta el siguiente paso disponible. */
  public async executeNextStep(): Promise<void> {
    const plan = this.currentPlan;
    if (!plan || plan.status === "COMPLETED" || plan.status === "HALTED" || plan.status === "WAITING_CONSENT") {
      return;
    }

    if (plan.currentStepIndex >= plan.steps.length) {
      plan.status = "COMPLETED";
      this.emit({
        type: "task_finished",
        planId: plan.planId,
        finalStatus: "COMPLETED",
        durationMs: 0,
        summary: `Plan completado: ${plan.steps.length} pasos ejecutados.`,
      });
      return;
    }

    const step = plan.steps[plan.currentStepIndex];
    step.status = "EXECUTING";

    const tool = this.registry.get(step.toolId);
    if (!tool) {
      step.status = "FAILED";
      step.observation = { error: `Herramienta "${step.toolId}" no encontrada en el Tool Registry` };
      this.emit({
        type: "step_failed",
        stepIndex: plan.currentStepIndex,
        toolId: step.toolId,
        error: `Tool not found: ${step.toolId}`,
      });
      plan.currentStepIndex++;
      this.executeNextStep();
      return;
    }

    this.emit({
      type: "step_executing",
      stepIndex: plan.currentStepIndex,
      toolId: step.toolId,
      toolName: step.toolName,
    });

    // ─── Permission check via Permission Engine ───
    const verdict = this.permissionEngine.evaluateV2(
      {
        id: tool.id,
        name: tool.name,
        agentOwner: tool.agentOwner,
        description: tool.description,
        risk: tool.risk,
        capabilities: tool.capabilities,
        permissions: tool.permissions,
        maxSensitivity: tool.maxSensitivity,
        requiresApproval: tool.requiresApproval,
      },
      step.params
    );

    if (verdict.verdict === "FORBIDDEN") {
      step.status = "FAILED";
      step.observation = { error: verdict.reason };
      plan.status = "HALTED";
      this.emit({ type: "task_halted", planId: plan.planId, reason: verdict.reason });
      return;
    }

    if (verdict.verdict === "REQUIRES_CONSENT" || verdict.verdict === "REQUIRES_SPECIAL_CLEARANCE") {
      plan.status = "WAITING_CONSENT";
      step.status = "PENDING";
      this.pendingPermissionRequest = { step, eval: verdict };
      if (verdict.request) {
        this.emit({ type: "permission_required", request: verdict.request, evaluation: verdict });
      }
      return;
    }

    // ─── Ejecutar ───
    const startTime = Date.now();
    let result: Record<string, unknown>;

    try {
      result = await tool.handler(step.params);
      step.status = "OBSERVING";
    } catch (err: unknown) {
      result = { error: err instanceof Error ? err.message : String(err) };
      step.status = "FAILED";
    }

    const elapsed = Date.now() - startTime;

    if (step.status === "OBSERVING") {
      globalTrustEngine.recordToolSuccess(step.toolId, elapsed);
      this.emit({
        type: "step_completed",
        stepIndex: plan.currentStepIndex,
        toolId: step.toolId,
        success: true,
        observation: result,
        ms: elapsed,
      });
    } else {
      globalTrustEngine.recordToolFailure(step.toolId, elapsed);
      this.emit({
        type: "step_failed",
        stepIndex: plan.currentStepIndex,
        toolId: step.toolId,
        error: String(result.error || "Error desconocido"),
      });
    }

    step.observation = result;
    step.status = "COMPLETED";

    // Replanificar si hay anomalias
    this.planner.replan(plan, result);
    plan.currentStepIndex++;

    // Siguiente paso
    this.executeNextStep();
  }

  /** Confirma permiso otorgado por el usuario. */
  public async grantPendingPermission(): Promise<void> {
    if (!this.pendingPermissionRequest || !this.currentPlan) return;
    const { request } = this.pendingPermissionRequest.eval;
    if (request) {
      this.permissionEngine.grant(request, true);
      globalTrustEngine.recordDecision(
        request.toolId, request.targetResource, "INTERNAL", "approved"
      );
      this.emit({ type: "permission_granted", requestId: request.id });
    }

    this.currentPlan.status = "IN_PROGRESS";
    this.pendingPermissionRequest = null;
    this.executeNextStep();
  }

  /** Deniega el permiso pendiente. */
  public denyPendingPermission(): void {
    if (this.currentPlan) {
      this.currentPlan.status = "HALTED";
    }
    if (this.pendingPermissionRequest?.eval.request) {
      this.emit({
        type: "permission_denied",
        requestId: this.pendingPermissionRequest.eval.request.id,
      });
    }
    this.pendingPermissionRequest = null;
  }
}
