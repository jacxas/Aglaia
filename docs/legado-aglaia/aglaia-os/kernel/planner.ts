// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v1
// Componente 3: Planner / Reasoner (Generador Dinámico de Flujos)
// "El Planner no responde. Hace planes. Y replanifica ante cada observación."
// ═══════════════════════════════════════════════════════════════════════════════

import { type ToolRegistryV2 } from './tool-registry.v2';

export interface PlanStep {
  stepNumber: number;
  toolId: string;
  toolName: string;
  actionSummary: string;
  params: Record<string, unknown>;
  expectedOutput: string;
  status: 'PENDING' | 'EXECUTING' | 'OBSERVING' | 'COMPLETED' | 'FAILED' | 'REPLANNED';
  observation?: unknown;
}

export interface ExecutionPlan {
  planId: string;
  userGoal: string;
  steps: PlanStep[];
  currentStepIndex: number;
  status: 'READY' | 'IN_PROGRESS' | 'WAITING_CONSENT' | 'COMPLETED' | 'HALTED';
}

export class Planner {
  constructor(public toolRegistry: ToolRegistryV2) {
    // Planner listo para orquestar
  }

  /**
   * Toma la meta del usuario y genera un workflow de pasos secuenciales.
   * No devuelve texto conversacional directo.
   */
  generatePlan(goal: string): ExecutionPlan {
    const lower = goal.toLowerCase();
    const steps: PlanStep[] = [];
    const planId = `plan-${Math.random().toString(36).substring(2, 8)}`;

    if (lower.includes('arregla') || lower.includes('corregir') || lower.includes('compil') || lower.includes('debug')) {
      steps.push({
        stepNumber: 1,
        toolId: 'code.project.index',
        toolName: 'Indexador de Proyecto y Símbolos',
        actionSummary: '1. Leer manifiestos (Cargo.toml / package.json) y símbolos AST',
        params: { projectPath: './claws-kernel' },
        expectedOutput: 'Detección de framework y árbol de símbolos del proyecto',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 2,
        toolId: 'code.test.run',
        toolName: 'Suite de Certificación Local',
        actionSummary: '2. Ejecutar tests unitarios para capturar errores o advertencias de compilación',
        params: { testSuite: 'cargo test --workspace' },
        expectedOutput: 'Resultados de ejecución y reporte de latencia p95',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 3,
        toolId: 'browser.extract.content',
        toolName: 'Extracción Documental CDP',
        actionSummary: '3. Consultar tablas de notas de versión e incompatibilidades en Playwright offline',
        params: { selector: 'table.release-notes' },
        expectedOutput: 'Tabla con requerimientos de versión en limpio',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 4,
        toolId: 'code.ast.refactor',
        toolName: 'Motor de Refactorización AST',
        actionSummary: '4. Modificar archivos AST aplicando correcciones de sintaxis herméticas',
        params: { filePath: 'src/main.rs', refactorGoal: 'sanitizar variables e inyectar validaciones' },
        expectedOutput: 'Diff limpio y recuento de líneas modificadas',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 5,
        toolId: 'code.test.run',
        toolName: 'Suite de Certificación Local',
        actionSummary: '5. Volver a verificar tests tras aplicar refactor de código',
        params: { testSuite: 'cargo test --workspace' },
        expectedOutput: 'Confirmación 100% de integridad sin regresiones',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 6,
        toolId: 'code.git.commit',
        toolName: 'Controlador Git Soberano',
        actionSummary: '6. Registrar commit firmado y estructurado en la bóveda local',
        params: { commitMessage: 'fix(kernel): resolver warnings deterministas e inyectar sanitizador' },
        expectedOutput: 'Commit hash criptográfico generado',
        status: 'PENDING'
      });
    } else if (lower.includes('scrap') || lower.includes('navega') || lower.includes('cdp') || lower.includes('playwright') || lower.includes('github')) {
      steps.push({
        stepNumber: 1,
        toolId: 'browser.cdp.navigate',
        toolName: 'Instancia Playwright CDP Universal',
        actionSummary: '1. Abrir instancia hermética CDP y navegar a GitHub repository',
        params: { url: 'https://github.com/claws-kernel/releases' },
        expectedOutput: 'HTML cargado sin rastreadores publicitarios',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 2,
        toolId: 'browser.extract.content',
        toolName: 'Extracción Documental y de Tablas',
        actionSummary: '2. Extraer notas de versión, tablas de compatibilidad y hashes',
        params: { selector: 'table.compatibility-matrix' },
        expectedOutput: 'Datos estructurados en limpio',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 3,
        toolId: 'memory.vector.search',
        toolName: 'Búsqueda Semántica Vectorial',
        actionSummary: '3. Cruzar datos extraídos con la base de resoluciones locales en SQLite',
        params: { prompt: 'verificar compatibilidad con Actix y Rust 2026' },
        expectedOutput: 'Anotación semántica coincidente de la base local',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 4,
        toolId: 'desktop.filesystem.write',
        toolName: 'Escritor de Bóveda (Mutación)',
        actionSummary: '4. Guardar reporte consolidado de compatibilidad en el santuario de descargas',
        params: { path: '~/descargas/temporales/reporte_cdp.txt', content: 'Matriz verificada vía CDP Universal' },
        expectedOutput: 'Escritura confirmada con conteo de bytes',
        status: 'PENDING'
      });
    } else {
      // Plan por defecto
      steps.push({
        stepNumber: 1,
        toolId: 'desktop.filesystem.read',
        toolName: 'Explorador de Bóveda (Lectura)',
        actionSummary: '1. Escanear directorio local y examinar topología del santuario',
        params: { path: '~/proyectos/claws_kernel' },
        expectedOutput: 'Estructura de archivos y clasificación de seguridad',
        status: 'PENDING'
      });
      steps.push({
        stepNumber: 2,
        toolId: 'memory.sqlite.query',
        toolName: 'Memory Vault SQLite',
        actionSummary: '2. Consultar logs previos de transacciones deterministas en la base relacional',
        params: { query: 'SELECT * FROM vault_audit LIMIT 5' },
        expectedOutput: 'Filas de auditoría inmutable obtenidas',
        status: 'PENDING'
      });
    }

    return {
      planId,
      userGoal: goal,
      steps,
      currentStepIndex: 0,
      status: 'READY'
    };
  }

  /**
   * Replanifica pasos siguientes si la observación de un paso revela anomalías.
   */
  replan(plan: ExecutionPlan, observation: unknown): ExecutionPlan {
    const obsStr = JSON.stringify(observation);
    // Si la observación indica advertencia o error, se inyecta un paso correctivo intermedio
    if (obsStr.includes('warn') || obsStr.includes('error')) {
      const currentIdx = plan.currentStepIndex;
      const nextStepNum = plan.steps[currentIdx].stepNumber + 0.5;
      
      const newStep: PlanStep = {
        stepNumber: nextStepNum,
        toolId: 'memory.vector.search',
        toolName: 'Búsqueda Semántica Vectorial (Replanificación)',
        actionSummary: `↳ Replanificado: Buscar solución en base vectorial para la anomalía detectada`,
        params: { prompt: `solucionar: ${obsStr.slice(0, 40)}` },
        expectedOutput: 'Anotación resolutiva del conocimiento vectorial',
        status: 'PENDING'
      };

      plan.steps.splice(currentIdx + 1, 0, newStep);
    }
    return { ...plan };
  }
}
