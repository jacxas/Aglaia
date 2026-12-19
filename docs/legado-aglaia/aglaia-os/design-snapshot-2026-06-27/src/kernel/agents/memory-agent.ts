// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v1
// Agente Especializado 4: MemoryAgent (SQLite + Vector DB + Knowledge Graph)
// "Los tres sirven para cosas distintas."
// ═══════════════════════════════════════════════════════════════════════════════

import { type ToolRegistry } from '../tool-registry';

export interface MemoryNode {
  id: string;
  type: 'project' | 'preference' | 'error_solution' | 'covenant_rule';
  title: string;
  content: string;
  embedding?: number[];
  relations: { targetId: string; relationType: string }[];
}

export class MemoryAgent {
  private localVault: Map<string, MemoryNode> = new Map();

  constructor(private registry: ToolRegistry) {
    this.seedInitialMemory();
    this.registerTools();
  }

  private seedInitialMemory(): void {
    this.localVault.set('mem-1', {
      id: 'mem-1',
      type: 'preference',
      title: 'Aislamiento Soberano y Cifrado',
      content: 'El usuario exige que las tareas de refactorización local y escaneo de filesystem nunca envíen código fuente a la nube.',
      relations: [{ targetId: 'mem-2', relationType: 'enforces' }]
    });
    this.localVault.set('mem-2', {
      id: 'mem-2',
      type: 'covenant_rule',
      title: 'Pacto de Consentimiento Háptico',
      content: 'Cualquier modificación mutante o commit en Git debe autorizarse mediante deslizamiento de sello de oro.',
      relations: []
    });
  }

  private registerTools(): void {
    // 1. SQLite Relational Query
    this.registry.register({
      id: 'memory.sqlite.query',
      name: 'Memory Vault SQLite (Consultas Estructuradas)',
      description: 'Consulta tablas relacionales locales para auditar logs e historial determinista de pasos.',
      agentOwner: 'MemoryAgent',
      permissions: ['memory_read'],
      execution: 'local',
      risk: 'low',
      inputSchema: { query: 'string' },
      outputSchema: { rows: 'any[]' },
      handler: async (params) => ({
        status: 'success',
        queryExecuted: params.query || 'SELECT * FROM vault_nodes',
        rowsReturned: Array.from(this.localVault.values())
      })
    });

    // 2. Vector DB Semantic Search
    this.registry.register({
      id: 'memory.vector.search',
      name: 'Búsqueda Semántica Vectorial (Embeddings Locales)',
      description: 'Encuentra similitudes semánticas en el historial de resoluciones previas o documentación cacheada.',
      agentOwner: 'MemoryAgent',
      permissions: ['memory_read'],
      execution: 'local',
      risk: 'low',
      inputSchema: { prompt: 'string' },
      outputSchema: { matches: 'any[]' },
      handler: async (params) => {
        const p = String(params.prompt || '');
        return {
          status: 'success',
          matchTop: 'Resolución previa idéntica encontrada: "Añadir anotación #[derive(Serialize)] en Actix"',
          similarityScore: 0.96,
          queryText: p
        };
      }
    });

    // 3. Knowledge Graph Link
    this.registry.register({
      id: 'memory.graph.link',
      name: 'Grafo de Conocimiento (Conexiones de Linaje)',
      description: 'Vincula proyectos con reglas del Covenant, repositorios, configuraciones de SLM y transacciones.',
      agentOwner: 'MemoryAgent',
      permissions: ['memory_write'],
      execution: 'local',
      risk: 'medium',
      inputSchema: { source: 'string', target: 'string', relation: 'string' },
      outputSchema: { graphSize: 'number' },
      handler: async (params) => ({
        status: 'success',
        message: `Nodo [${params.source || 'claws_kernel'}] vinculado con [${params.target || 'Pacto_Soberano'}] bajo relación (${params.relation || 'belongs_to'}).`,
        graphNodesCount: this.localVault.size + 1
      })
    });
  }

  getVaultEntries(): MemoryNode[] {
    return Array.from(this.localVault.values());
  }
}
