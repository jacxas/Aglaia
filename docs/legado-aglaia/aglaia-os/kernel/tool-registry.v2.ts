// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Tool Registry v2 — Capability Negotiation + Sensitivity Classification
// ═══════════════════════════════════════════════════════════════════════════════

export type ExecutionMode = 'local' | 'remote' | 'hybrid';
export type RiskLevel = 'low' | 'medium' | 'high';
export type SensitivityLevel = 'PUBLIC' | 'INTERNAL' | 'PRIVATE' | 'SECRET' | 'CRITICAL';

export type Capability =
  | 'read'
  | 'write'
  | 'execute'
  | 'search'
  | 'edit'
  | 'compile'
  | 'test'
  | 'git_commit'
  | 'browser_navigate'
  | 'scrape'
  | 'ui_automate'
  | 'network_egress'
  | 'sandbox_spawn';

export interface ToolManifestV2 {
  id: string;
  name: string;
  description: string;
  agentOwner: 'DesktopAgent' | 'BrowserAgent' | 'CodeAgent' | 'MemoryAgent' | 'SandboxAgent' | 'System';
  runtime: 'gold' | 'graphite' | 'bifrontal' | 'sandbox';
  capabilities: Capability[];
  permissions: string[];
  maxSensitivity: SensitivityLevel;
  requiresApproval: boolean;
  supportsRedaction: boolean;
  risk: RiskLevel;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  handler: (params: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export class ToolRegistryV2 {
  private tools = new Map<string, ToolManifestV2>();

  register(m: ToolManifestV2): void {
    this.tools.set(m.id, m);
  }

  get(id: string): ToolManifestV2 | undefined {
    return this.tools.get(id);
  }

  list(agentOwner?: string): ToolManifestV2[] {
    const all = Array.from(this.tools.values());
    return agentOwner ? all.filter(t => t.agentOwner === agentOwner) : all;
  }

  /** Capability Negotiation — Planner descubre herramientas por capacidad */
  findByCapability(cap: Capability, maxRisk: RiskLevel = 'high'): ToolManifestV2[] {
    const order = { low: 0, medium: 1, high: 2 };
    return Array.from(this.tools.values()).filter(t =>
      t.capabilities.includes(cap) && order[t.risk ?? 'medium'] <= order[maxRisk]
    );
  }

  /** Filtra por sensibilidad máxima aceptada */
  filterBySensitivity(maxAllowed: SensitivityLevel): ToolManifestV2[] {
    const order: Record<SensitivityLevel, number> = { PUBLIC:0, INTERNAL:1, PRIVATE:2, SECRET:3, CRITICAL:4 };
    const limit = order[maxAllowed];
    return Array.from(this.tools.values()).filter(t => order[t.maxSensitivity] >= limit);
  }

  exportInventory() {
    return {
      total: this.tools.size,
      byAgent: Object.fromEntries(
        ['DesktopAgent','BrowserAgent','CodeAgent','MemoryAgent','SandboxAgent','System']
          .map(a => [a, this.list(a).length])
      ),
      tools: Array.from(this.tools.values()).map(t => ({
        id: t.id, name: t.name, runtime: t.runtime,
        capabilities: t.capabilities,
        maxSensitivity: t.maxSensitivity,
        requiresApproval: t.requiresApproval
      }))
    };
  }
}

export const globalToolRegistryV2 = new ToolRegistryV2();
