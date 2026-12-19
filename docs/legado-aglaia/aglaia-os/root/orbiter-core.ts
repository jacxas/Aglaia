// ═══════════════════════════════════════════════════════════════════════════════
// AGLAIA OS — Kernel v1
// Orbiter Core: Aurum/Grafito Gate
// "Lo que puede permanecer en la fortaleza, permanecerá.
//  Solo lo que debe ascender, ascenderá."
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Types & Interfaces ──────────────────────────────────────────────────────

/** Los cuatro modos soberanos del orbe */
export type OrbMode = 'GRAPHITE' | 'GOLD' | 'BIFRONTAL' | 'BLOCKED';

/** Estados visuales del orbe en la UI */
export type OrbVisualState = 'gold_liquid' | 'graphite' | 'bronze_sealed' | 'opal_iridescent' | 'divided';

/** Nivel de severidad para sellos de seguridad */
export type SeverityLevel = 'neutral' | 'warning' | 'imperative';

/** Contextos de ejecución permitidos */
export type ExecutionContext = 'local' | 'remote';

/** Contextos de ejecución con calificación binaria */
export type AllowedContexts = ExecutionContext[];

/** Calidad de decisión */
export interface DecisionScore {
  context: ExecutionContext;
  confidence: number;        // 0.0 - 1.0
  reason: string;
  requiresPermission: boolean;
  modelSuggested?: string;
  fallbackAllowed: boolean;
  visualState: OrbVisualState;
}

/** Recurso de hardware monitoreado */
export interface ResourceState {
  gpuVramGB: number;
  isOnline: boolean;
  localModelsCached: string[];
  cpuLoadPercent: number;
  ramAvailableGB: number;
}

/** Un paso individual de un plan (RawPlan) */
export interface RawPlanStep {
  stepId: number;
  tool: string;
  action: string;
  params: Record<string, unknown>;
}

/** Un paso enriquecido por el Orbiter Core */
export interface EnrichedPlanStep extends RawPlanStep {
  context: ExecutionContext;
  model: string;
  reason: string;
  visualState: OrbVisualState;
  confidence: number;
  fallbackAllowed: boolean;
  requiresPermission: boolean;
}

/** Plan completo enriquecido */
export interface EnrichedPlan {
  planId: string;
  steps: EnrichedPlanStep[];
  sessionId: string;
  timestamp: Date;
}

/** Manifiesto de una herramienta registrada */
export interface ToolManifest {
  name: string;
  description: string;
  allowedContexts: AllowedContexts;
  preferredContext: ExecutionContext;
  requiresInternet: boolean;
  handlesSensitiveData: boolean;
  localModelRequired?: string;
  remoteModelRequired?: string;
  fallbackAllowed: boolean;
  permissions: string[];
}

/** Políticas de datos del Covenant del usuario */
export interface DataPolicy {
  defaultMode: ExecutionContext;
  forceLocal: boolean;
  forceRemote: boolean;
  isolationMode: 'standard' | 'maximum';
  privacyTags: {
    confidential: ExecutionContext;  // siempre 'local'
    restricted: ExecutionContext;    // normalmente 'local'
    public: ExecutionContext;        // puede ser 'remote'
    santuario: ExecutionContext;     // siempre 'local'
  };
}

/** Eventos emitidos hacia la UI */
export type OrbEvent =
  | { type: 'orb:transition'; from: OrbVisualState; to: OrbVisualState; reason: string; progress: number; ms: number }
  | { type: 'orb:pulse'; intensity: 0.3 | 0.6 | 1.0; material: 'liquid' | 'solid'; durationMs: number }
  | { type: 'orb:seal'; message: string; severity: SeverityLevel }
  | { type: 'orb:manifest'; text: string; durationMs: number };

/** Callback que la UI debe registrar para recibir eventos */
export type OrbEventCallback = (event: OrbEvent) => void;

/** Contexto de ejecución completo */
export interface ExecutionContextState {
  user: DataPolicy;
  resource: ResourceState;
  toolRegistry: Map<string, ToolManifest>;
}

/** Registro de decisión persistido en Memory Vault */
export interface OrbDecisionRecord {
  id: string;
  sessionId: string;
  stepId: number;
  tool: string;
  decidedContext: ExecutionContext;
  reason: string;
  modelUsed: string;
  timestamp: Date;
  resourceState: ResourceState;
  covenantVersion: string;
  confidence: number;
}

// ─── Orbiter Core ────────────────────────────────────────────────────────────

/**
 * Orbiter Core
 *
 * Árbitro soberano entre el escritorio local y la red celestial.
 * Decide el contexto de ejecución para cada paso de un plan
 * siguiendo una jerarquía inalterable de 5 niveles.
 *
 * Emite eventos visuales para que la UI de Aglaia
 * transforme el orbe en tiempo real.
 */
export class OrbiterCore {
  private readonly toolRegistry: Map<string, ToolManifest> = new Map();
  private readonly decisionHistory: OrbDecisionRecord[] = [];
  private readonly eventSubscribers: Set<OrbEventCallback> = new Set();

  private sessionId: string = crypto.randomUUID?.() ?? Math.random().toString(36).substring(2, 15);
  private covenantVersion: string = 'aglaia-covenant-v1.0';
  private resourceState: ResourceState = {
    gpuVramGB: 0,
    isOnline: false,
    localModelsCached: [],
    cpuLoadPercent: 0,
    ramAvailableGB: 0,
  };
  private userDataPolicy: DataPolicy = {
    defaultMode: 'local',
    forceLocal: false,
    forceRemote: false,
    isolationMode: 'standard',
    privacyTags: {
      confidential: 'local',
      restricted: 'local',
      public: 'remote',
      santuario: 'local',
    },
  };

  private lastVisualState: OrbVisualState = 'gold_liquid';

  // ── Constructor ──────────────────────────────────────────────────────

  constructor(initialResources?: Partial<ResourceState>) {
    if (initialResources) {
      this.resourceState = { ...this.resourceState, ...initialResources };
    }
  }

  // ── Registry Methods ─────────────────────────────────────────────────

  /** Registra una herramienta en el Tool Registry */
  registerTool(manifest: ToolManifest): void {
    if (this.toolRegistry.has(manifest.name)) {
      console.warn(`[OrbiterCore] Tool "${manifest.name}" ya registrada. Sobrescribiendo.`);
    }
    this.toolRegistry.set(manifest.name, manifest);
    this.emitEvent({
      type: 'orb:pulse',
      intensity: 0.3,
      material: 'solid',
      durationMs: 200,
    });
  }

  /** Obtiene el manifiesto de una herramienta */
  getTool(name: string): ToolManifest | undefined {
    return this.toolRegistry.get(name);
  }

  /** Lista todas las herramientas registradas */
  getRegisteredTools(): ToolManifest[] {
    return Array.from(this.toolRegistry.values());
  }

  // ── State Updates ────────────────────────────────────────────────────

  /** Actualiza el estado de recursos del entorno */
  updateResourceState(partial: Partial<ResourceState>): void {
    this.resourceState = { ...this.resourceState, ...partial };
  }

  /** Actualiza las políticas de datos del usuario */
  updateDataPolicy(partial: Partial<DataPolicy>): void {
    this.userDataPolicy = { ...this.userDataPolicy, ...partial };
  }

  /** Forza un modo específico desde la UI */
  setForcedMode(mode: 'none' | 'local' | 'remote'): void {
    this.userDataPolicy.forceLocal = mode === 'local';
    this.userDataPolicy.forceRemote = mode === 'remote';
  }

  // ── Event System ─────────────────────────────────────────────────────

  /** Suscribe un callback para recibir eventos del orbe */
  subscribe(callback: OrbEventCallback): () => void {
    this.eventSubscribers.add(callback);
    return () => this.eventSubscribers.delete(callback);
  }

  private emitEvent(event: OrbEvent): void {
    this.eventSubscribers.forEach(cb => {
      try { cb(event); } catch (err) {
        console.error('[OrbiterCore] Error en subscriber:', err);
      }
    });
  }

  private transitionTo(newState: OrbVisualState, reason: string): void {
    if (newState === this.lastVisualState) return;
    this.emitEvent({
      type: 'orb:transition',
      from: this.lastVisualState,
      to: newState,
      reason,
      progress: 1.0,
      ms: 600,
    });
    this.lastVisualState = newState;
  }

  // ── Core Decision Pipeline ───────────────────────────────────────────

  /**
   * Enríquece un plan completo, decidiendo el contexto de cada paso.
   */
  async enrichPlan(
    plan: { planId: string; steps: RawPlanStep[] }
  ): Promise<EnrichedPlan> {
    this.transitionTo('divided', 'Iniciando análisis de plan...');

    const enrichedSteps: EnrichedPlanStep[] = [];

    for (const step of plan.steps) {
      const score = this.decideStepContext(step);

      const model = score.context === 'local'
        ? this.resourceState.localModelsCached[0] ?? 'llama-3.1-70b-local-q4'
        : 'claude-sonnet-4-remote';

      enrichedSteps.push({
        ...step,
        context: score.context,
        model,
        reason: score.reason,
        visualState: score.visualState,
        confidence: score.confidence,
        fallbackAllowed: score.fallbackAllowed,
        requiresPermission: score.requiresPermission,
      });
    }

    // Registrar decisión completa
    const planRecord: EnrichedPlan = {
      planId: plan.planId,
      steps: enrichedSteps,
      sessionId: this.sessionId,
      timestamp: new Date(),
    };

    // Persistir cada decisión individual
    for (const es of enrichedSteps) {
      this.persistDecision(es);
    }

    this.transitionTo('gold_liquid', 'Plan enriquecido y listo.');
    return planRecord;
  }

  /**
   * Decide el contexto de un paso individual.
   * Sigue la jerarquía inalterable de 5 niveles.
   */
  decideStepContext(step: RawPlanStep): DecisionScore {
    const toolManifest = this.toolRegistry.get(step.tool);

    // ── NIVEL 1: Mandato explícito del usuario ─────────────────────────
    if (this.userDataPolicy.forceLocal) {
      return this.buildScore('local', 1.0,
        'Mandato explícito del usuario: modo local forzado.',
        'graphite', false, false);
    }
    if (this.userDataPolicy.forceRemote) {
      if (toolManifest && !toolManifest.allowedContexts.includes('remote')) {
        return this.buildScore('local', 0.6,
          `Herramienta "${step.tool}" no soporta remoto. Degradando a local.`,
          'graphite', true, false);
      }
      return this.buildScore('remote', 1.0,
        'Mandato explícito del usuario: modo remoto forzado.',
        'gold_liquid', false, false);
    }

    // ── NIVEL 2: Declaración del Tool Manifest ─────────────────────────
    if (!toolManifest) {
      return this.buildScore('local', 0.5,
        `Herramienta "${step.tool}" no registrada. Modo local por defecto.`,
        'graphite', true, true);
    }

    if (toolManifest.allowedContexts.length === 1) {
      const onlyContext = toolManifest.allowedContexts[0];
      if (onlyContext === 'local') {
        return this.buildScore('local', 0.95,
          `"${step.tool}" solo opera en modo local (declarado en manifiesto).`,
          'graphite', false, false);
      }
      if (onlyContext === 'remote') {
        if (!this.resourceState.isOnline) {
          return this.buildScore('local', 0.4,
            `"${step.tool}" requiere internet pero no hay conexión. Bloqueado.`,
            'bronze_sealed', false, true);
        }
        return this.buildScore('remote', 0.9,
          `"${step.tool}" requiere contexto remoto.`,
          'gold_liquid', false, false);
      }
    }

    // ── NIVEL 3: Política de Datos del Usuario ─────────────────────────
    const paramsStr = JSON.stringify(step.params).toLowerCase();

    // Detectar etiquetas de privacidad en los parámetros
    if (this.matchesTag(paramsStr, ['santuario', 'secret', 'confidencial', 'private', 'credentials'])) {
      return this.buildScore('local', 1.0,
        'Datos etiquetados como santuario o confidencial. Hermetismo activado.',
        'graphite', false, false);
    }

    if (this.matchesTag(paramsStr, ['restricted', 'internal', 'proprietary'])) {
      return this.buildScore('local', 0.9,
        'Datos restringidos. Ejecutando en modo local.',
        'graphite', false, false);
    }

    // ── NIVEL 4: Estado del Entorno Físico ─────────────────────────────
    if (toolManifest.requiresInternet && !this.resourceState.isOnline) {
      return this.buildScore('local', 0.3,
        'Sin conexión a internet. Fallback a modelo local.',
        'graphite', true, false);
    }

    if (toolManifest.handlesSensitiveData && this.resourceState.isOnline) {
      return this.buildScore('local', 0.85,
        'Herramienta maneja datos sensibles. Prefiriendo contexto local por seguridad.',
        'graphite', false, false);
    }

    // ── NIVEL 5: Optimización Calidad vs Soberanía ─────────────────────
    const preferred = toolManifest.preferredContext;
    if (preferred === 'local') {
      return this.buildScore('local', 0.8,
        `"${step.tool}" prefiere ejecución local. Recursos locales suficientes.`,
        'graphite', true, false);
    }

    if (preferred === 'remote' && this.resourceState.isOnline) {
      return this.buildScore('remote', 0.85,
        `"${step.tool}" optimizado para ejecución remota. Calidad superior esperada.`,
        'gold_liquid', true, this.userDataPolicy.isolationMode === 'maximum');
    }

    // Fallback determinista
    return this.buildScore('local', 0.5,
      'Evaluación completa sin conclusión clara. Modo local por defecto soberano.',
      'graphite', true, true);
  }

  // ── Helper Methods ───────────────────────────────────────────────────

  private buildScore(
    context: ExecutionContext,
    confidence: number,
    reason: string,
    visualState: OrbVisualState,
    fallbackAllowed: boolean,
    requiresPermission: boolean
  ): DecisionScore {
    return {
      context,
      confidence,
      reason,
      visualState,
      fallbackAllowed,
      requiresPermission,
    };
  }

  private matchesTag(text: string, keywords: string[]): boolean {
    return keywords.some(kw => text.includes(kw));
  }

  private persistDecision(step: EnrichedPlanStep): void {
    const record: OrbDecisionRecord = {
      id: crypto.randomUUID?.() ?? Math.random().toString(36).substring(2, 18),
      sessionId: this.sessionId,
      stepId: step.stepId,
      tool: step.tool,
      decidedContext: step.context,
      reason: step.reason,
      modelUsed: step.model,
      timestamp: new Date(),
      resourceState: { ...this.resourceState },
      covenantVersion: this.covenantVersion,
      confidence: step.confidence,
    };
    this.decisionHistory.push(record);

    // Emitir evento de pulso según la decisión
    if (step.context === 'local') {
      this.emitEvent({
        type: 'orb:pulse',
        intensity: 0.6,
        material: 'solid',
        durationMs: 400,
      });
    } else {
      this.emitEvent({
        type: 'orb:pulse',
        intensity: 0.6,
        material: 'liquid',
        durationMs: 400,
      });
    }
  }

  // ── Query Methods ────────────────────────────────────────────────────

  /** Obtiene el historial completo de decisiones */
  getDecisionHistory(): OrbDecisionRecord[] {
    return [...this.decisionHistory];
  }

  /** Obtiene el estado visual actual del orbe */
  getCurrentVisualState(): OrbVisualState {
    return this.lastVisualState;
  }

  /** Obtiene el estado de recursos actual */
  getResourceState(): ResourceState {
    return { ...this.resourceState };
  }

  /** Genera un manifiesto de seguridad para presentar en pantalla */
  generateManifest(step: EnrichedPlanStep): string {
    const modeLabel = step.context === 'local' ? 'GRAFITO (Fortaleza Hermética)' : 'ORO (Conexión Celestial)';
    return [
      `⚜️ AGLAIA OS — Manifiesto de Ejecución ⚜️`,
      ``,
      `Procedimiento: ${step.tool} › ${step.action}`,
      `Modo Determinado: ${modeLabel}`,
      `Confianza: ${(step.confidence * 100).toFixed(0)}%`,
      `Modelo: ${step.model}`,
      `Razón: ${step.reason}`,
      ``,
      this.userDataPolicy.isolationMode === 'maximum'
        ? '🔒 Aislamiento Máximo Activado — No se transmiten datos fuera de la bóveda local.'
        : '🛡️ Soberanía de Datos Preservada — Políticas del Covenant en vigor.',
      ``,
      `— Aglaia OS Kernel v1, Aurum/Grafito Gate`,
    ].join('\n');
  }

  /** Exporta el estado completo del Orbiter Core para depuración */
  exportDebugState(): Record<string, unknown> {
    return {
      sessionId: this.sessionId,
      covenantVersion: this.covenantVersion,
      lastVisualState: this.lastVisualState,
      resourceState: this.resourceState,
      userDataPolicy: this.userDataPolicy,
      registeredTools: this.getRegisteredTools().map(t => t.name),
      decisionCount: this.decisionHistory.length,
    };
  }
}

// ─── Default Instance (Singleton para la aplicación) ─────────────────────────

let defaultInstance: OrbiterCore | null = null;

/**
 * Obtiene o crea la instancia global del Orbiter Core.
 * Útil para integración con React sin prop drilling excesivo.
 */
export function getOrbiterCore(initialResources?: Partial<ResourceState>): OrbiterCore {
  if (!defaultInstance) {
    defaultInstance = new OrbiterCore(initialResources);
  }
  return defaultInstance;
}

/**
 * Reinicia la instancia global (útil para tests o reseteo de sesión).
 */
export function resetOrbiterCore(): void {
  defaultInstance = null;
}
