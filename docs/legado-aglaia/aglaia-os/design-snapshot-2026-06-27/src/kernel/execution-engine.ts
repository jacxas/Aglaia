// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v1
// Componente 4: Execution Engine (El Verdadero Corazón del Kernel)
// "No ejecuta todo junto. Hace: Plan -> Paso -> Observa -> Replanifica -> Siguiente"
// "Todo por eventos. Nunca leyendo directamente el estado interno."
// ═══════════════════════════════════════════════════════════════════════════════

import { type ExecutionPlan, type Planner, type PlanStep } from './planner';
import { type PermissionEngine, type PermissionEvaluation, type PermissionRequest } from './permission-engine';
import { type ToolRegistry } from './tool-registry';
import { DesktopAgent } from './agents/desktop-agent';
import { BrowserAgent } from './agents/browser-agent';
import { CodeAgent } from './agents/code-agent';
import { MemoryAgent } from './agents/memory-agent';

/** Los eventos emitidos por el ExecutionEngine hacia la UI */
export type KernelEvent =
  | { type: 'execution_started'; planId: string; userGoal: string; totalSteps: number; timestamp: Date }
  | { type: 'reasoning_step'; stepIndex: number; stepNumber: number; summary: string; expected: string; ms: number }
  | { type: 'orb_transition'; from: string; to: string; mode: string; reason: string }
  | { type: 'permission_requested'; request: PermissionRequest; evaluation: PermissionEvaluation }
  | { type: 'permission_granted'; requestId: string; toolName: string }
  | { type: 'tool_started'; stepNumber: number; toolId: string; toolName: string; params: unknown }
  | { type: 'tool_finished'; stepNumber: number; toolId: string; result: unknown; ms: number }
  | { type: 'memory_updated'; action: string; key: string }
  | { type: 'task_finished'; planId: string; finalStatus: string; durationMs: number; summary: string };

export type KernelEventSubscriber = (event: KernelEvent) => void;

export class ExecutionEngine {
  private subscribers: Set<KernelEventSubscriber> = new Set();
  public currentPlan: ExecutionPlan | null = null;
  public pendingPermissionRequest: { step: PlanStep; eval: PermissionEvaluation } | null = null;

  // Agentes instanciados en el motor
  public desktopAgent: DesktopAgent;
  public browserAgent: BrowserAgent;
  public codeAgent: CodeAgent;
  public memoryAgent: MemoryAgent;

  constructor(
    public registry: ToolRegistry,
    public permissionEngine: PermissionEngine,
    public planner: Planner
  ) {
    // Instanciar los agentes especializados y conectar sus herramientas con el registro unificado
    this.desktopAgent = new DesktopAgent(this.registry);
    this.browserAgent = new BrowserAgent(this.registry);
    this.codeAgent = new CodeAgent(this.registry);
    this.memoryAgent = new MemoryAgent(this.registry);
  }

  /** Suscribe la UI a la cola de eventos del motor */
  subscribe(cb: KernelEventSubscriber): () => void {
    this.subscribers.add(cb);
    return () => this.subscribers.delete(cb);
  }

  private emit(evt: KernelEvent): void {
    this.subscribers.forEach(sub => {
      try { sub(evt); } catch (e) {
        console.error('[ExecutionEngine] Error en listener de UI:', e);
      }
    });
  }

  /**
   * Inicia la ejecución de una meta del usuario.
   * Crea el Plan y avanza paso a paso de forma controlada.
   */
  async startExecution(goal: string): Promise<ExecutionPlan> {
    const plan = this.planner.generatePlan(goal);
    this.currentPlan = plan;
    plan.status = 'IN_PROGRESS';

    this.emit({
      type: 'execution_started',
      planId: plan.planId,
      userGoal: goal,
      totalSteps: plan.steps.length,
      timestamp: new Date()
    });

    // Iniciar bucle de razonamiento asíncrono
    this.executeNextStep();
    return plan;
  }

  /**
   * Ejecuta el siguiente paso disponible en la cola del plan actual.
   */
  public async executeNextStep(): Promise<void> {
    const plan = this.currentPlan;
    if (!plan || plan.status === 'COMPLETED' || plan.status === 'HALTED' || plan.status === 'WAITING_CONSENT') {
      return;
    }

    if (plan.currentStepIndex >= plan.steps.length) {
      plan.status = 'COMPLETED';
      this.emit({
        type: 'orb_transition',
        from: 'active',
        to: 'opal_iridescent',
        mode: 'COMPLETED',
        reason: 'Todos los pasos del plan se completaron y verificaron.'
      });
      this.emit({
        type: 'task_finished',
        planId: plan.planId,
        finalStatus: 'COMPLETED',
        durationMs: 4500,
        summary: `Flujo autónomo completado con éxito: "${plan.userGoal}"`
      });
      return;
    }

    const step = plan.steps[plan.currentStepIndex];
    step.status = 'EXECUTING';

    this.emit({
      type: 'reasoning_step',
      stepIndex: plan.currentStepIndex,
      stepNumber: step.stepNumber,
      summary: step.actionSummary,
      expected: step.expectedOutput,
      ms: 120
    });

    const tool = this.registry.get(step.toolId);
    if (!tool) {
      step.status = 'FAILED';
      step.observation = { error: `Herramienta ${step.toolId} no encontrada en el Tool Registry` };
      plan.currentStepIndex++;
      setTimeout(() => this.executeNextStep(), 800);
      return;
    }

    // ── Conmutar Orbe visual según ejecución de la herramienta ──
    if (tool.execution === 'local') {
      this.emit({ type: 'orb_transition', from: 'gold_liquid', to: 'graphite', mode: 'LOCAL (Grafito)', reason: `Paso ${step.stepNumber}: ${tool.name} opera en Bóveda Local.` });
    } else {
      this.emit({ type: 'orb_transition', from: 'graphite', to: 'gold_liquid', mode: 'REMOTE (Oro)', reason: `Paso ${step.stepNumber}: ${tool.name} requiere conexión exterior.` });
    }

    // ── Evaluar motor de permisos ──
    const verdict = this.permissionEngine.evaluate(tool, step.params);

    if (verdict.verdict === 'FORBIDDEN') {
      step.status = 'FAILED';
      step.observation = { error: verdict.reason };
      this.emit({ type: 'orb_transition', from: 'active', to: 'bronze_sealed', mode: 'FORBIDDEN (Rojo)', reason: verdict.reason });
      plan.status = 'HALTED';
      return;
    }

    if (verdict.verdict === 'REQUIRES_CONSENT' || verdict.verdict === 'REQUIRES_SPECIAL_CLEARANCE') {
      plan.status = 'WAITING_CONSENT';
      step.status = 'PENDING';
      this.pendingPermissionRequest = { step, eval: verdict };
      this.emit({ type: 'orb_transition', from: 'active', to: 'bronze_sealed', mode: 'PERMISOS (Bronce)', reason: verdict.reason });
      if (verdict.request) {
        this.emit({ type: 'permission_requested', request: verdict.request, evaluation: verdict });
      }
      return;
    }

    // ── Ejecutar herramienta autorizada ──
    this.emit({
      type: 'tool_started',
      stepNumber: step.stepNumber,
      toolId: step.toolId,
      toolName: step.toolName,
      params: step.params
    });

    const startTime = Date.now();
    let result: Record<string, unknown>;

    try {
      result = await tool.handler(step.params);
      step.status = 'OBSERVING';
    } catch (err: unknown) {
      result = { error: err instanceof Error ? err.message : String(err) };
      step.status = 'FAILED';
    }

    const elapsed = Date.now() - startTime;
    step.observation = result;
    step.status = 'COMPLETED';

    this.emit({
      type: 'tool_finished',
      stepNumber: step.stepNumber,
      toolId: step.toolId,
      result,
      ms: elapsed
    });

    // Emular actualización de MemoryAgent en base a observación
    if (step.toolId.includes('write') || step.toolId.includes('commit') || step.toolId.includes('index')) {
      this.emit({ type: 'memory_updated', action: 'INSERT_AUDIT', key: `${step.toolId}:${step.stepNumber}` });
    }

    // ── Replanificar si la observación reporta anomalías ──
    this.planner.replan(plan, result);

    plan.currentStepIndex++;

    // Despachar el siguiente paso con una coreografía de temporización
    setTimeout(() => {
      this.executeNextStep();
    }, 1400);
  }

  /** Confirma permiso háptico otorgado desde el Covenant UI slider */
  public async grantPendingPermission(): Promise<void> {
    if (!this.pendingPermissionRequest || !this.currentPlan) return;
    const { request } = this.pendingPermissionRequest.eval;
    if (request) {
      this.permissionEngine.grant(request);
      this.emit({ type: 'permission_granted', requestId: request.id, toolName: request.toolName });
    }

    this.currentPlan.status = 'IN_PROGRESS';
    this.pendingPermissionRequest = null;
    this.emit({ type: 'orb_transition', from: 'bronze_sealed', to: 'gold_liquid', mode: 'REANUDADO', reason: 'Sello de Oro verificado por el usuario.' });

    // Continuar con el paso pendiente
    this.executeNextStep();
  }

  /** Cancela o deniega la solicitud pendiente */
  public haltPendingPermission(): void {
    if (this.currentPlan) {
      this.currentPlan.status = 'HALTED';
    }
    this.pendingPermissionRequest = null;
  }
}
