// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v1
// Componente 1: Tool Registry (Registro Vivo de Herramientas)
// ═══════════════════════════════════════════════════════════════════════════════

export type ExecutionMode = 'local' | 'remote' | 'hybrid';
export type RiskLevel = 'low' | 'medium' | 'high';

export interface ToolManifest {
  id: string;
  name: string;
  description: string;
  agentOwner: 'DesktopAgent' | 'BrowserAgent' | 'CodeAgent' | 'MemoryAgent' | 'System';
  permissions: string[];
  execution: ExecutionMode;
  risk: RiskLevel;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  handler: (params: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export class ToolRegistry {
  private tools: Map<string, ToolManifest> = new Map();

  constructor() {
    // Registro inicial vacío; los agentes registrarán sus herramientas al iniciarse
  }

  /** Registra una nueva herramienta de forma dinámica */
  register(manifest: ToolManifest): void {
    if (this.tools.has(manifest.id)) {
      console.warn(`[ToolRegistry] Herramienta "${manifest.id}" ya registrada. Sobrescribiendo.`);
    }
    this.tools.set(manifest.id, manifest);
  }

  /** Obtiene una herramienta por su ID */
  get(id: string): ToolManifest | undefined {
    return this.tools.get(id);
  }

  /** Lista todas las herramientas disponibles o filtradas por agente */
  list(agentOwner?: string): ToolManifest[] {
    const all = Array.from(this.tools.values());
    if (agentOwner) {
      return all.filter(t => t.agentOwner === agentOwner);
    }
    return all;
  }

  /** Busca herramientas que cumplan con una capacidad específica */
  search(keyword: string): ToolManifest[] {
    const lower = keyword.toLowerCase();
    return Array.from(this.tools.values()).filter(
      t => t.id.toLowerCase().includes(lower) ||
           t.name.toLowerCase().includes(lower) ||
           t.description.toLowerCase().includes(lower)
    );
  }

  /** Exporta el inventario de herramientas registradas */
  exportInventory(): { total: number; tools: unknown[] } {
    return {
      total: this.tools.size,
      tools: Array.from(this.tools.values()).map(t => ({
        id: t.id,
        name: t.name,
        agent: t.agentOwner,
        execution: t.execution,
        risk: t.risk,
        permissions: t.permissions
      }))
    };
  }
}

export const globalToolRegistry = new ToolRegistry();
