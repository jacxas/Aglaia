import { describe, it, expect } from "vitest";
import { registerWebTools } from "./guard";
import { globalMissionCompiler } from "./mission-compiler";
import { globalCapabilityGraph } from "./capability-graph";
import { globalToolRegistryV2 } from "./tool-registry.v2";

// Las tools web se registran en guard.test.ts; en este archivo garantizamos la base:
registerWebTools([
  { id: "calculateExpression", name: "calculateExpression", description: "Evalúa expresiones matemáticas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "listScratchpads", name: "listScratchpads", description: "Lista las notas guardadas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "writeScratchpad", name: "writeScratchpad", description: "Escribe una nota persistente.", capabilities: ["write"], maxSensitivity: "PRIVATE", risk: "medium" },
  { id: "runLocalCommand", name: "runLocalCommand", description: "Ejecuta un comando local con sandbox.", capabilities: ["execute"], maxSensitivity: "SECRET", risk: "high" },
]);

describe("Mission Compiler (portado de AGLAIA OS)", () => {
  it("compila un goal cuyo nodo existe en el grafo → manifiesto válido", () => {
    const result = globalMissionCompiler.compile("writeScratchpad");
    expect(result.manifest).not.toBeNull();
    expect(result.manifest?.valid).toBe(true);
    expect(result.manifest?.totalSteps).toBe(1);
    expect(result.manifest?.steps[0].toolId).toBe("writeScratchpad");
    expect(result.manifest?.steps[0].rollbackAvailable).toBe(true); // capability write
    expect(result.compilationTimeMs).toBeGreaterThanOrEqual(0);
  });

  it("tool de alto riesgo se marca destructiva con confirmación requerida", () => {
    const result = globalMissionCompiler.compile("runLocalCommand");
    expect(result.manifest?.steps[0].isDestructive).toBe(true);
    expect(result.manifest?.steps[0].trustRequired).toBe("confirm");
    expect(result.manifest?.rollbackPlan).toBeDefined();
  });

  it("goal no resoluble → error explícito y sin manifiesto", () => {
    const result = globalMissionCompiler.compile("vestir_de_purpura_al_orbe");
    expect(result.manifest).toBeNull();
    expect(result.errors[0]).toMatch(/No se pudo resolver/);
  });

  it("el grafo exporta nodos de las tools web", () => {
    const graph = globalCapabilityGraph.exportGraph();
    const ids = graph.nodes.map((n) => n.id);
    expect(ids).toContain("calculateExpression");
    expect(ids).toContain("writeScratchpad");
  });

  it("cada manifiesto incluye trust score y costo estimado", () => {
    const result = globalMissionCompiler.compile("calculateExpression");
    expect(result.manifest?.trustScore).toBeGreaterThanOrEqual(0);
    expect(result.manifest?.cost).toBeDefined();
    expect(result.manifest?.estimatedTimeMs).toBeGreaterThan(0);
  });

  it("las tools registradas siguen disponibles en el registry", () => {
    expect(globalToolRegistryV2.get("listScratchpads")).toBeDefined();
  });
});
