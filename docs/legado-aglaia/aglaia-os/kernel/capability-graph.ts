// AGLAIA OS — Capability Graph
// Fase 2 del Kernel: Registro de herramientas como grafo de dependencias.
// Reemplaza la lista plana del ToolRegistry por relaciones semanticas.
//
// Ejemplo:
//   git.push -> requires -> [network, git.auth, filesystem.read]
//   code.test.run -> requires -> [terminal.run, filesystem.read]
//
// El Planner ya no necesita "memorizar" nada.
// Descubre automaticamente que necesita para ejecutar una herramienta.

import { globalEventBus } from "./event-bus";

// --- Tipos ---

export type CapabilityRequirement = 
  | { kind: "tool"; toolId: string }
  | { kind: "capability"; capability: string }
  | { kind: "permission"; permission: string }
  | { kind: "network"; level: "none" | "local" | "internet" }
  | { kind: "auth"; provider: string };

export interface GraphNode {
  toolId: string;
  name: string;
  description: string;
  agentOwner: string;
  runtime: "gold" | "graphite" | "bifrontal" | "sandbox";
  // Dependencias: que necesita esta herramienta para funcionar
  requires: CapabilityRequirement[];
  // Lo que esta herramienta proporciona
  provides: string[];
  // Herramientas que dependen de esta
  dependedBy: Set<string>;
  // Metadata para el Planner
  averageTimeMs: number;
  failureRate: number;
  isDestructive: boolean;
  canRollback: boolean;
}

export interface DependencyChain {
  toolId: string;
  chain: string[];          // secuencia de herramientas necesarias
  missingCapabilities: string[];
  totalEstimatedMs: number;
  viable: boolean;
}

// --- Capability Graph ---

export class CapabilityGraph {
  private nodes = new Map<string, GraphNode>();
  private capabilityIndex = new Map<string, Set<string>>(); // capability -> toolIds

  constructor() {
    this.initCoreGraph();
  }

  private initCoreGraph(): void {
    // --- Capa 0: Primitivas del SO ---
    this.addNode({
      toolId: "desktop.filesystem.read",
      name: "Filesystem Read",
      description: "Lectura del sistema de archivos local",
      agentOwner: "DesktopAgent",
      runtime: "graphite",
      requires: [],
      provides: ["filesystem_read", "file_content"],
      dependedBy: new Set(),
      averageTimeMs: 15,
      failureRate: 0.01,
      isDestructive: false,
      canRollback: false,
    });

    this.addNode({
      toolId: "desktop.filesystem.write",
      name: "Filesystem Write",
      description: "Escritura en sistema de archivos local. Crea directorios padres.",
      agentOwner: "DesktopAgent",
      runtime: "graphite",
      requires: [
        { kind: "permission", permission: "filesystem_write" },
        { kind: "capability", capability: "write" },
      ],
      provides: ["filesystem_write", "file_mutation"],
      dependedBy: new Set(),
      averageTimeMs: 25,
      failureRate: 0.02,
      isDestructive: true,
      canRollback: false,
    });

    this.addNode({
      toolId: "desktop.terminal.run",
      name: "Terminal Executor",
      description: "Ejecucion de comandos en el SO",
      agentOwner: "DesktopAgent",
      runtime: "graphite",
      requires: [
        { kind: "permission", permission: "terminal_run" },
      ],
      provides: ["command_execution", "process_spawn"],
      dependedBy: new Set(),
      averageTimeMs: 500,
      failureRate: 0.05,
      isDestructive: true,
      canRollback: false,
    });

    // --- Capa 1: Git (depende de filesystem + terminal) ---
    this.addNode({
      toolId: "code.git.status",
      name: "Git Status",
      description: "Estado del repositorio Git",
      agentOwner: "CodeAgent",
      runtime: "graphite",
      requires: [
        { kind: "tool", toolId: "desktop.terminal.run" },
        { kind: "tool", toolId: "desktop.filesystem.read" },
      ],
      provides: ["git_status", "repo_state"],
      dependedBy: new Set(),
      averageTimeMs: 200,
      failureRate: 0.01,
      isDestructive: false,
      canRollback: false,
    });

    this.addNode({
      toolId: "code.git.stage",
      name: "Git Stage",
      description: "Agrega archivos al staging area",
      agentOwner: "CodeAgent",
      runtime: "graphite",
      requires: [
        { kind: "tool", toolId: "code.git.status" },
        { kind: "tool", toolId: "desktop.filesystem.read" },
      ],
      provides: ["git_staging", "staged_files"],
      dependedBy: new Set(),
      averageTimeMs: 100,
      failureRate: 0.01,
      isDestructive: false,
      canRollback: true,
    });

    this.addNode({
      toolId: "code.git.commit",
      name: "Git Commit",
      description: "Commit firmado con mensaje descriptivo",
      agentOwner: "CodeAgent",
      runtime: "graphite",
      requires: [
        { kind: "tool", toolId: "code.git.stage" },
        { kind: "tool", toolId: "desktop.terminal.run" },
      ],
      provides: ["git_commit", "version_snapshot"],
      dependedBy: new Set(),
      averageTimeMs: 300,
      failureRate: 0.02,
      isDestructive: false,
      canRollback: true,
    });

    this.addNode({
      toolId: "code.git.push",
      name: "Git Push",
      description: "Push a remoto con autenticacion",
      agentOwner: "CodeAgent",
      runtime: "gold",
      requires: [
        { kind: "tool", toolId: "code.git.commit" },
        { kind: "network", level: "internet" },
        { kind: "auth", provider: "git" },
      ],
      provides: ["git_push", "remote_sync"],
      dependedBy: new Set(),
      averageTimeMs: 2000,
      failureRate: 0.05,
      isDestructive: true,
      canRollback: false,
    });

    // --- Capa 2: Code Tools ---
    this.addNode({
      toolId: "code.project.index",
      name: "Code Indexer",
      description: "Indexa proyecto: archivos, extensiones, estructura",
      agentOwner: "CodeAgent",
      runtime: "graphite",
      requires: [
        { kind: "tool", toolId: "desktop.filesystem.read" },
      ],
      provides: ["project_structure", "code_index"],
      dependedBy: new Set(),
      averageTimeMs: 150,
      failureRate: 0.02,
      isDestructive: false,
      canRollback: false,
    });

    this.addNode({
      toolId: "code.test.run",
      name: "Test Runner",
      description: "Ejecuta tests, lint, build",
      agentOwner: "CodeAgent",
      runtime: "graphite",
      requires: [
        { kind: "tool", toolId: "desktop.terminal.run" },
        { kind: "tool", toolId: "desktop.filesystem.read" },
      ],
      provides: ["test_results", "build_artifacts"],
      dependedBy: new Set(),
      averageTimeMs: 5000,
      failureRate: 0.10,
      isDestructive: false,
      canRollback: false,
    });

    // --- Capa 3: Browser ---
    this.addNode({
      toolId: "browser.cdp.navigate",
      name: "Browser Navigator",
      description: "Navegacion web via CDP",
      agentOwner: "BrowserAgent",
      runtime: "gold",
      requires: [
        { kind: "network", level: "internet" },
      ],
      provides: ["web_navigation", "page_content"],
      dependedBy: new Set(),
      averageTimeMs: 2000,
      failureRate: 0.05,
      isDestructive: false,
      canRollback: false,
    });

    this.addNode({
      toolId: "browser.extract.content",
      name: "Content Extractor",
      description: "Extraccion de contenido web",
      agentOwner: "BrowserAgent",
      runtime: "gold",
      requires: [
        { kind: "tool", toolId: "browser.cdp.navigate" },
      ],
      provides: ["web_content", "scraped_data"],
      dependedBy: new Set(),
      averageTimeMs: 1500,
      failureRate: 0.05,
      isDestructive: false,
      canRollback: false,
    });
  }

  // --- API del Grafo ---

  addNode(node: Omit<GraphNode, "dependedBy"> & { dependedBy?: Set<string> }): void {
    const n: GraphNode = {
      ...node,
      dependedBy: node.dependedBy || new Set(),
    };
    this.nodes.set(n.toolId, n);

    // Indexar capacidades
    for (const cap of n.provides) {
      if (!this.capabilityIndex.has(cap)) {
        this.capabilityIndex.set(cap, new Set());
      }
      this.capabilityIndex.get(cap)!.add(n.toolId);
    }

    // Actualizar dependencias inversas
    for (const req of n.requires) {
      if (req.kind === "tool") {
        const target = this.nodes.get(req.toolId);
        if (target) {
          target.dependedBy.add(n.toolId);
        }
      }
    }

    globalEventBus.emit("capability_graph.node_added" as any, {
      toolId: n.toolId,
      provides: n.provides,
      requires: n.requires,
    }, "CapabilityGraph");
  }

  getNode(toolId: string): GraphNode | undefined {
    return this.nodes.get(toolId);
  }

  /** Encuentra la cadena de dependencias completa para ejecutar una herramienta */
  getDependencyChain(toolId: string): DependencyChain {
    const node = this.nodes.get(toolId);
    if (!node) {
      return {
        toolId,
        chain: [],
        missingCapabilities: [toolId],
        totalEstimatedMs: 0,
        viable: false,
      };
    }

    const visited = new Set<string>();
    const chain: string[] = [];
    const missing: string[] = [];
    let totalMs = 0;

    const traverse = (id: string): boolean => {
      if (visited.has(id)) return true;
      visited.add(id);

      const n = this.nodes.get(id);
      if (!n) {
        missing.push(id);
        return false;
      }

      // Procesar dependencias primero (orden topologico)
      for (const req of n.requires) {
        if (req.kind === "tool") {
          if (!traverse(req.toolId)) {
            missing.push(req.toolId);
            return false;
          }
        } else if (req.kind === "network" && req.level === "internet") {
          // Verificar disponibilidad de red (mock)
        } else if (req.kind === "auth") {
          // Verificar autenticacion (mock)
        }
      }

      chain.push(id);
      totalMs += n.averageTimeMs;
      return true;
    };

    const viable = traverse(toolId);

    return {
      toolId,
      chain,
      missingCapabilities: missing,
      totalEstimatedMs: totalMs,
      viable,
    };
  }

  /** Encuentra herramientas que proporcionan cierta capacidad */
  findByCapability(capability: string): GraphNode[] {
    const toolIds = this.capabilityIndex.get(capability);
    if (!toolIds) return [];
    return Array.from(toolIds)
      .map(id => this.nodes.get(id)!)
      .filter(Boolean);
  }

  /** Obtener todas las herramientas ordenadas por capa (topologico) */
  getTopologicalOrder(): GraphNode[] {
    const visited = new Set<string>();
    const result: GraphNode[] = [];

    const visit = (nodeId: string) => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);
      
      const node = this.nodes.get(nodeId);
      if (!node) return;

      for (const req of node.requires) {
        if (req.kind === "tool") {
          visit(req.toolId);
        }
      }
      
      result.push(node);
    };

    for (const id of this.nodes.keys()) {
      visit(id);
    }

    return result;
  }

  /** Resuelve un goal en herramientas necesarias */
  resolveGoal(goal: string): { tools: string[]; chain: DependencyChain | null } {
    // Mapeo simple de goals a tool IDs
    const goalMap: Record<string, string> = {
      "git_push": "code.git.push",
      "git_commit": "code.git.commit",
      "run_tests": "code.test.run",
      "index_project": "code.project.index",
      "browse": "browser.cdp.navigate",
      "scrape": "browser.extract.content",
      "read_file": "desktop.filesystem.read",
      "write_file": "desktop.filesystem.write",
      "run_command": "desktop.terminal.run",
    };

    const toolId = goalMap[goal] || goal;
    const chain = this.getDependencyChain(toolId);

    return {
      tools: chain.chain,
      chain,
    };
  }

  /** Exportar el grafo para visualizacion */
  exportGraph(): { nodes: { id: string; label: string; runtime: string }[]; edges: { from: string; to: string }[] } {
    const nodes = Array.from(this.nodes.values()).map(n => ({
      id: n.toolId,
      label: n.name,
      runtime: n.runtime,
    }));

    const edges: { from: string; to: string }[] = [];
    for (const node of this.nodes.values()) {
      for (const req of node.requires) {
        if (req.kind === "tool") {
          edges.push({ from: req.toolId, to: node.toolId });
        }
      }
    }

    return { nodes, edges };
  }

  getAllNodes(): GraphNode[] {
    return Array.from(this.nodes.values());
  }
}

// --- Instancia global ---

export const globalCapabilityGraph = new CapabilityGraph();
