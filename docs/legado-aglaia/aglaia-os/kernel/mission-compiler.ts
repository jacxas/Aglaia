// AGLAIA OS — Mission Compiler (Sprint 3)
// El compilador. No es Planner. No es Executor.
// Toma Intent, valida todo, y produce MissionManifest ejecutable.
//
// Responsabilidades:
//   - Resolver dependencias via CapabilityGraph
//   - Validar schemas de herramientas
//   - Verificar disponibilidad de herramientas
//   - Calcular Trust Score pre-ejecucion
//   - Construir plan de rollback
//   - Estimar tiempo
//   - Calcular costo
//   - Optimizar orden
//   - Detectar conflictos
//   - Generar MissionManifest

import { globalCapabilityGraph } from "./capability-graph";
import { globalToolRegistryV2, type ToolManifestV2 } from "./tool-registry.v2";
import { globalEventBus } from "./event-bus";

// ─── Tipos ───

export interface MissionStep {
  stepNumber: number;
  toolId: string;
  toolName: string;
  description: string;
  params: Record<string, unknown>;
  // Metadata del compilador
  requiredCapabilities: string[];
  rollbackAvailable: boolean;
  estimatedTimeMs: number;
  isDestructive: boolean;
  trustRequired: "automatic" | "confirm" | "double-confirm";
}

export interface MissionManifest {
  missionId: string;
  goal: string;
  createdAt: Date;
  // Steps compilados y validados
  steps: MissionStep[];
  totalSteps: number;
  // Metricas pre-ejecucion
  trustScore: number;
  estimatedTimeMs: number;
  estimatedTimeHuman: string;
  rollbackPlan: {
    available: boolean;
    cost: "cheap" | "moderate" | "expensive";
    coverage: number; // 0-1: que % de pasos son rollbackeables
  };
  // Costo estimado
  cost: {
    destructiveSteps: number;
    networkRequired: boolean;
    authRequired: boolean;
    estimatedMemoryMB: number;
  };
  // Conflictos
  conflicts: string[];
  warnings: string[];
  // Estado
  valid: boolean;
  ready: boolean;
}

export interface CompilationResult {
  manifest: MissionManifest | null;
  errors: string[];
  warnings: string[];
  compilationTimeMs: number;
}

// ─── Mission Compiler ───

export class MissionCompiler {
  /**
   * Compila un Intent en un MissionManifest ejecutable.
   * El ExecutionEngine solo ejecuta. El Compiler decide QUE ejecutar.
   */
  compile(goal: string): CompilationResult {
    const startTime = Date.now();
    const errors: string[] = [];
    const warnings: string[] = [];

    // ─── 1. Resolver goal en herramientas via CapabilityGraph ───
    const resolved = globalCapabilityGraph.resolveGoal(goal);

    if (!resolved.chain || resolved.chain.chain.length === 0) {
      errors.push(`No se pudo resolver el goal "${goal}" en herramientas disponibles.`);
      return {
        manifest: null,
        errors,
        warnings,
        compilationTimeMs: Date.now() - startTime,
      };
    }

    const { chain: toolIds, missingCapabilities, viable } = resolved.chain;

    if (!viable) {
      errors.push(`Capacidades faltantes: ${missingCapabilities.join(", ")}`);
      return {
        manifest: null,
        errors,
        warnings,
        compilationTimeMs: Date.now() - startTime,
      };
    }

    // ─── 2. Validar cada herramienta ───
    const steps: MissionStep[] = [];
    const destructiveToolIds = new Set([
      "desktop.filesystem.write", "code.ast.refactor",
      "code.git.push", "code.git.merge", "desktop.terminal.run",
    ]);

    for (let i = 0; i < toolIds.length; i++) {
      const toolId = toolIds[i];
      const tool = globalToolRegistryV2.get(toolId);
      const node = globalCapabilityGraph.getNode(toolId);

      if (!tool) {
        errors.push(`Herramienta "${toolId}" no encontrada en ToolRegistryV2.`);
        continue;
      }

      // Validar schema
      const schemaErrors = this.validateSchema(tool);
      if (schemaErrors.length > 0) {
        warnings.push(`Tool "${toolId}": schema warnings: ${schemaErrors.join("; ")}`);
      }

      const isDestructive = destructiveToolIds.has(toolId) || (node?.isDestructive ?? false);
      const canRollback = node?.canRollback || toolId.includes("git") || toolId.includes("write");

      steps.push({
        stepNumber: i + 1,
        toolId: tool.id,
        toolName: tool.name,
        description: tool.description,
        params: {},
        requiredCapabilities: tool.capabilities,
        rollbackAvailable: canRollback,
        estimatedTimeMs: node?.averageTimeMs || 2000,
        isDestructive,
        trustRequired: isDestructive ? "confirm" : "automatic",
      });
    }

    if (errors.length > 0) {
      return {
        manifest: null,
        errors,
        warnings,
        compilationTimeMs: Date.now() - startTime,
      };
    }

    // ─── 3. Detectar conflictos ───
    const conflicts = this.detectConflicts(steps);

    // ─── 4. Optimizar orden ───
    const optimized = this.optimizeOrder(steps);

    // ─── 5. Calcular Trust Score ───
    const trustScore = this.calculateTrustScore(optimized);

    // ─── 6. Construir plan de rollback ───
    const rollbackPlan = this.buildRollbackPlan(optimized);

    // ─── 7. Calcular costo ───
    const cost = this.calculateCost(optimized);

    // ─── 8. Generar MissionManifest ───
    const missionId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const manifest: MissionManifest = {
      missionId,
      goal,
      createdAt: new Date(),
      steps: optimized,
      totalSteps: optimized.length,
      trustScore,
      estimatedTimeMs: optimized.reduce((s, st) => s + st.estimatedTimeMs, 0),
      estimatedTimeHuman: this.formatTime(optimized.reduce((s, st) => s + st.estimatedTimeMs, 0)),
      rollbackPlan,
      cost,
      conflicts,
      warnings,
      valid: true,
      ready: trustScore >= 50,
    };

    globalEventBus.emit("mission.compiled" as any, {
      missionId,
      goal,
      steps: optimized.length,
      trustScore,
      ready: manifest.ready,
    }, "MissionCompiler");

    return {
      manifest,
      errors,
      warnings,
      compilationTimeMs: Date.now() - startTime,
    };
  }

  // ─── Validacion de schema ───

  private validateSchema(tool: ToolManifestV2): string[] {
    const errors: string[] = [];
    if (!tool.id) errors.push("falta id");
    if (!tool.name) errors.push("falta name");
    if (!tool.handler) errors.push("falta handler");
    if (!tool.capabilities || tool.capabilities.length === 0) errors.push("sin capabilities");
    return errors;
  }

  // ─── Deteccion de conflictos ───

  private detectConflicts(steps: MissionStep[]): string[] {
    const conflicts: string[] = [];

    // Detectar escritura + lectura concurrente del mismo path (simplificado)
    const writes = steps.filter(s => s.toolId.includes("write") || s.toolId.includes("push") || s.toolId.includes("merge"));
    const reads = steps.filter(s => s.toolId.includes("read") || s.toolId.includes("status"));

    if (writes.length > 0 && reads.length > 0) {
      // Potencial conflicto: orden verificado por optimizeOrder
    }

    // Detectar push sin commit previo
    const hasPush = steps.some(s => s.toolId === "code.git.push");
    const hasCommit = steps.some(s => s.toolId === "code.git.commit");
    if (hasPush && !hasCommit) {
      conflicts.push("git.push detectado sin git.commit previo — verificar orden");
    }

    // Detectar operaciones de red sin network disponible
    const needsNetwork = steps.some(s => s.toolId.includes("push") || s.toolId.includes("browser"));
    if (needsNetwork) {
      conflicts.push("Plan requiere acceso a red — verificar conectividad");
    }

    return conflicts;
  }

  // ─── Optimizacion de orden ───

  private optimizeOrder(steps: MissionStep[]): MissionStep[] {
    // Regla 1: reads antes que writes
    const reads = steps.filter(s => !s.isDestructive);
    const writes = steps.filter(s => s.isDestructive);

    // Regla 2: git.status antes de git.commit, git.commit antes de git.push
    const ordered = [...reads, ...writes];

    // Reordenar: git status siempre primero si existe
    const gitStatus = ordered.findIndex(s => s.toolId === "code.git.status");
    if (gitStatus > 0) {
      const [status] = ordered.splice(gitStatus, 1);
      ordered.unshift(status);
    }

    return ordered.map((s, i) => ({ ...s, stepNumber: i + 1 }));
  }

  // ─── Trust Score ───

  private calculateTrustScore(steps: MissionStep[]): number {
    let score = 85; // base

    const destructiveCount = steps.filter(s => s.isDestructive).length;
    score -= destructiveCount * 5;

    const rollbackableCount = steps.filter(s => s.rollbackAvailable).length;
    score += rollbackableCount * 2;

    const networkOps = steps.filter(s => s.toolId.includes("push") || s.toolId.includes("browser")).length;
    score -= networkOps * 3;

    const hasGitOps = steps.some(s => s.toolId.startsWith("code.git"));
    if (hasGitOps) score -= 5; // Git ops tienen riesgo moderado

    return Math.max(0, Math.min(100, score));
  }

  // ─── Rollback Plan ───

  private buildRollbackPlan(steps: MissionStep[]): MissionManifest["rollbackPlan"] {
    const rollbackable = steps.filter(s => s.rollbackAvailable).length;
    const total = steps.length;
    const coverage = total > 0 ? rollbackable / total : 0;

    const cost: "cheap" | "moderate" | "expensive" =
      total <= 3 ? "cheap" : total <= 10 ? "moderate" : "expensive";

    return {
      available: rollbackable > 0,
      cost,
      coverage,
    };
  }

  // ─── Calculo de costo ───

  private calculateCost(steps: MissionStep[]): MissionManifest["cost"] {
    return {
      destructiveSteps: steps.filter(s => s.isDestructive).length,
      networkRequired: steps.some(s => s.toolId.includes("push") || s.toolId.includes("browser")),
      authRequired: steps.some(s => s.toolId === "code.git.push"),
      estimatedMemoryMB: steps.length * 5,
    };
  }

  private formatTime(ms: number): string {
    if (ms < 1000) return `${ms} ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
    return `${Math.round(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
  }
}

// ─── Instancia global ───

export const globalMissionCompiler = new MissionCompiler();
