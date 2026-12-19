// ? AGLAIA OS — Sovereign Trust Engine
// Fase 1 del Kernel: Confianza como capacidad del nucleo, no modulo aislado.
//
// Trust Score = Tool Trust + Workspace Trust + User Policy + Previous Decisions + Session Context
// Alimenta al Permission Engine para decisiones inteligentes, no binarias.
//
// Principio: AGLAIA aprende. No pregunta siempre. No calla siempre. Decide.

import { globalEventBus } from "./event-bus";
import type { SensitivityLevel } from "./policy-engine";

// --- Tipos fundamentales ---

export type TrustLevel = "NEVER" | "LOW" | "MEDIUM" | "HIGH" | "ABSOLUTE";

export interface WorkspaceRule {
  pathPattern: string;        // glob o ruta exacta
  trust: TrustLevel;
  reason: string;
  createdAt: Date;
}

export interface ToolReputation {
  toolId: string;
  calls: number;
  successes: number;
  failures: number;
  rollbacks: number;
  totalTimeMs: number;
  avgTimeMs: number;
  userOverrides: number;       // veces que el usuario dijo "si" cuando el sistema dijo "no"
  userDenials: number;         // veces que el usuario dijo "no" cuando el sistema dijo "si"
  lastUsed: Date | null;
  createdAt: Date;
}

export interface UserPolicy {
  id: string;
  description: string;
  // Que permite
  allowTools: string[];        // ids de herramientas
  allowCapabilities: string[]; // capacidades
  allowPaths: string[];        // rutas
  // Condiciones
  requireConfirmationAbove: SensitivityLevel | null; // null = nunca confirmar
  maxRiskLevel: "low" | "medium" | "high";
  // Estado
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface TrustDecision {
  trustScore: number;           // 0-100
  trustLevel: TrustLevel;
  // Desglose
  toolTrustScore: number;       // 0-40
  workspaceTrustScore: number;  // 0-25
  policyTrustScore: number;     // 0-20
  historyTrustScore: number;    // 0-10
  sessionTrustScore: number;    // 0-5
  // Recomendacion
  shouldAsk: boolean;
  shouldAutoApprove: boolean;
  shouldBlock: boolean;
  reason: string;
  // Contexto
  matchedPolicy: string | null;
  matchedWorkspaceRule: string | null;
  toolReputation: ToolReputation | null;
}

export interface TrustSession {
  sessionId: string;
  decisionsInSession: number;
  userOverridesInSession: number;
  consecutiveAutoApprovals: number;
  lastAction: "approve" | "deny" | "override" | "none";
  startedAt: Date;
}

// --- Trust Engine ---

export class TrustEngine {
  // Workspace Trust
  private workspaceRules: WorkspaceRule[] = [];
  
  // Tool Reputation
  private toolReputations = new Map<string, ToolReputation>();
  
  // User Policies
  private userPolicies: UserPolicy[] = [];
  
  // Session
  private currentSession: TrustSession;
  
  // Historial de decisiones previas (aprendizaje)
  private decisionHistory: Array<{
    toolId: string;
    path: string;
    sensitivity: SensitivityLevel;
    userChoice: "approved" | "denied" | "overridden_approve" | "overridden_deny";
    timestamp: Date;
  }> = [];

  constructor() {
    this.currentSession = this.newSession();
    this.initDefaultWorkspaceRules();
    this.initDefaultPolicies();
    this.loadFromStorage();
  }

  // --- Sesion ---

  private newSession(): TrustSession {
    return {
      sessionId: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      decisionsInSession: 0,
      userOverridesInSession: 0,
      consecutiveAutoApprovals: 0,
      lastAction: "none",
      startedAt: new Date(),
    };
  }

  resetSession(): void {
    this.currentSession = this.newSession();
  }

  // --- Workspace Trust ---

  private initDefaultWorkspaceRules(): void {
    const home = (typeof process !== "undefined" && process.env?.USERPROFILE) || (typeof process !== "undefined" && process.env?.HOME) || "C:\\Users\\JACXAS";
    
    this.workspaceRules = [
      { pathPattern: `${home}\\Desktop\\**`, trust: "HIGH", reason: "Escritorio del usuario", createdAt: new Date() },
      { pathPattern: `${home}\\Documents\\**`, trust: "HIGH", reason: "Documentos del usuario", createdAt: new Date() },
      { pathPattern: `${home}\\**\\projects\\**`, trust: "HIGH", reason: "Proyectos personales", createdAt: new Date() },
      { pathPattern: `${home}\\**\\repos\\**`, trust: "HIGH", reason: "Repositorios Git", createdAt: new Date() },
      { pathPattern: `**\\node_modules\\**`, trust: "MEDIUM", reason: "Dependencias (regenerables)", createdAt: new Date() },
      { pathPattern: `**\\.git\\**`, trust: "MEDIUM", reason: "Interno de Git", createdAt: new Date() },
      { pathPattern: `**\\temp\\**`, trust: "LOW", reason: "Archivos temporales", createdAt: new Date() },
      { pathPattern: `C:\\Windows\\**`, trust: "LOW", reason: "Sistema operativo", createdAt: new Date() },
      { pathPattern: `C:\\Program Files\\**`, trust: "LOW", reason: "Aplicaciones instaladas", createdAt: new Date() },
      { pathPattern: `**\\System32\\**`, trust: "NEVER", reason: "Critico del SO", createdAt: new Date() },
      { pathPattern: `**\\.env`, trust: "LOW", reason: "Credenciales", createdAt: new Date() },
      { pathPattern: `**\\*.pem`, trust: "LOW", reason: "Llaves privadas", createdAt: new Date() },
      { pathPattern: `**\\id_rsa*`, trust: "NEVER", reason: "Llaves SSH - nunca automatico", createdAt: new Date() },
    ];
  }

  addWorkspaceRule(rule: WorkspaceRule): void {
    this.workspaceRules.unshift(rule);
    this.persist();
    globalEventBus.emit("trust.workspace_rule_added" as any, rule, "TrustEngine");
  }

  private matchWorkspace(path: string): { trust: TrustLevel; reason: string } | null {
    const normalizedPath = path.replace(/\//g, "\\");
    
    // Buscar regla mas especifica (primero las agregadas por el usuario)
    for (const rule of this.workspaceRules) {
      const pattern = rule.pathPattern.replace(/\//g, "\\");
      
      // Coincidencia exacta
      if (normalizedPath === pattern) {
        return { trust: rule.trust, reason: rule.reason };
      }
      
      // Coincidencia glob simple (**)
      if (pattern.includes("**")) {
        const regexStr = pattern
          .replace(/\./g, "\\.")
          .replace(/\*\*/g, "___GLOBSTAR___")
          .replace(/\*/g, "[^\\\\]*")
          .replace(/___GLOBSTAR___/g, ".*");
        const regex = new RegExp(`^${regexStr}$`, "i");
        if (regex.test(normalizedPath)) {
          return { trust: rule.trust, reason: rule.reason };
        }
      }
      
      // Coincidencia de prefijo (path base)
      if (normalizedPath.toLowerCase().startsWith(pattern.replace(/\*\*/g, "").toLowerCase())) {
        return { trust: rule.trust, reason: rule.reason };
      }
    }
    
    return null;
  }

  getWorkspaceTrust(path: string): { trust: TrustLevel; reason: string } {
    const match = this.matchWorkspace(path);
    if (match) return match;
    return { trust: "MEDIUM", reason: "Ruta no clasificada (default)" };
  }

  // --- Tool Reputation ---

  getOrCreateToolReputation(toolId: string): ToolReputation {
    if (this.toolReputations.has(toolId)) {
      return this.toolReputations.get(toolId)!;
    }
    const rep: ToolReputation = {
      toolId,
      calls: 0,
      successes: 0,
      failures: 0,
      rollbacks: 0,
      totalTimeMs: 0,
      avgTimeMs: 0,
      userOverrides: 0,
      userDenials: 0,
      lastUsed: null,
      createdAt: new Date(),
    };
    this.toolReputations.set(toolId, rep);
    return rep;
  }

  recordToolSuccess(toolId: string, ms: number): void {
    const rep = this.getOrCreateToolReputation(toolId);
    rep.calls++;
    rep.successes++;
    rep.totalTimeMs += ms;
    rep.avgTimeMs = Math.round(rep.totalTimeMs / rep.calls);
    rep.lastUsed = new Date();
    this.persist();
  }

  recordToolFailure(toolId: string, ms: number): void {
    const rep = this.getOrCreateToolReputation(toolId);
    rep.calls++;
    rep.failures++;
    rep.totalTimeMs += ms;
    rep.avgTimeMs = Math.round(rep.totalTimeMs / rep.calls);
    rep.lastUsed = new Date();
    this.persist();
  }

  recordRollback(toolId: string): void {
    const rep = this.getOrCreateToolReputation(toolId);
    rep.rollbacks++;
    this.persist();
  }

  recordUserOverride(toolId: string, approved: boolean): void {
    const rep = this.getOrCreateToolReputation(toolId);
    if (approved) rep.userOverrides++;
    else rep.userDenials++;
    this.persist();
  }

  // --- User Policies ---

  private initDefaultPolicies(): void {
    this.userPolicies = [
      {
        id: "policy_dev_default",
        description: "Desarrollo diario: leer, editar, git, npm, tests",
        allowTools: [
          "desktop.filesystem.read",
          "desktop.filesystem.write",
          "desktop.filesystem.list_dir",
          "desktop.filesystem.home",
          "desktop.terminal.run",
          "code.project.index",
          "code.ast.refactor",
          "code.test.run",
          "code.git.status",
          "code.git.commit",
        ],
        allowCapabilities: ["read", "write", "edit", "execute", "compile", "test", "search", "git_commit"],
        allowPaths: [],
        requireConfirmationAbove: "SECRET",
        maxRiskLevel: "high",
        enabled: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "policy_browser_safe",
        description: "Navegacion web: leer docs, buscar informacion",
        allowTools: ["browser.cdp.navigate", "browser.extract.content"],
        allowCapabilities: ["browser_navigate", "scrape", "search"],
        allowPaths: [],
        requireConfirmationAbove: "INTERNAL",
        maxRiskLevel: "medium",
        enabled: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
  }

  addUserPolicy(policy: UserPolicy): void {
    this.userPolicies.unshift(policy);
    this.persist();
    globalEventBus.emit("trust.policy_added" as any, policy, "TrustEngine");
  }

  removeUserPolicy(policyId: string): void {
    this.userPolicies = this.userPolicies.filter(p => p.id !== policyId);
    this.persist();
  }

  getPolicies(): UserPolicy[] {
    return [...this.userPolicies];
  }

  private matchPolicy(toolId: string, capabilities: string[], path: string): UserPolicy | null {
    for (const policy of this.userPolicies) {
      if (!policy.enabled) continue;
      
      const toolMatch = policy.allowTools.length === 0 || policy.allowTools.includes(toolId);
      const capMatch = policy.allowCapabilities.length === 0 || 
        capabilities.some(c => policy.allowCapabilities.includes(c));
      const pathMatch = policy.allowPaths.length === 0 || 
        policy.allowPaths.some(p => path.toLowerCase().startsWith(p.toLowerCase()));
      
      if (toolMatch && capMatch && pathMatch) {
        return policy;
      }
    }
    return null;
  }

  // --- Decision History (aprendizaje) ---

  recordDecision(
    toolId: string,
    path: string,
    sensitivity: SensitivityLevel,
    userChoice: "approved" | "denied" | "overridden_approve" | "overridden_deny"
  ): void {
    this.decisionHistory.push({
      toolId,
      path,
      sensitivity,
      userChoice,
      timestamp: new Date(),
    });
    
    // Limitar historial en memoria a 500 entradas
    if (this.decisionHistory.length > 500) {
      this.decisionHistory = this.decisionHistory.slice(-500);
    }

    // Actualizar sesion
    this.currentSession.decisionsInSession++;
    if (userChoice === "overridden_approve" || userChoice === "overridden_deny") {
      this.currentSession.userOverridesInSession++;
    }
    this.currentSession.lastAction = 
      userChoice.includes("approve") ? "approve" : 
      userChoice.includes("deny") ? "deny" : "override";
    
    this.persist();
  }

  private findSimilarDecisions(toolId: string, _path: string, sensitivity: SensitivityLevel): {
    similarCount: number;
    approvalRate: number;
  } {
    const recentWindow = Date.now() - 30 * 24 * 60 * 60 * 1000; // 30 dias
    
    const similar = this.decisionHistory.filter(d => {
      if (d.timestamp.getTime() < recentWindow) return false;
      if (d.toolId !== toolId) return false;
      // Mismo nivel de sensibilidad o mayor
      const sensOrder = ["PUBLIC", "INTERNAL", "PRIVATE", "SECRET", "CRITICAL"];
      const dIdx = sensOrder.indexOf(d.sensitivity);
      const sIdx = sensOrder.indexOf(sensitivity);
      return dIdx >= sIdx;
    });
    
    if (similar.length === 0) return { similarCount: 0, approvalRate: 0.5 };
    
    const approved = similar.filter(d => 
      d.userChoice === "approved" || d.userChoice === "overridden_approve"
    ).length;
    
    return {
      similarCount: similar.length,
      approvalRate: approved / similar.length,
    };
  }

  // --- Trust Score Calculation ---

  /** Calcula el Trust Score completo para una operacion. */
  evaluate(
    toolId: string,
    capabilities: string[],
    path: string,
    sensitivity: SensitivityLevel,
    risk: "low" | "medium" | "high"
  ): TrustDecision {
    // 1. Tool Trust (0-40 puntos)
    const rep = this.getOrCreateToolReputation(toolId);
    let toolTrustScore = 0;
    
    if (rep.calls > 0) {
      const successRate = rep.successes / rep.calls;
      toolTrustScore += Math.round(successRate * 20); // 0-20 por tasa de exito
      
      if (rep.calls > 10) toolTrustScore += 5;        // +5 por uso frecuente
      if (rep.calls > 100) toolTrustScore += 5;        // +5 por muy usado
      
      if (rep.userOverrides > rep.userDenials) toolTrustScore += 5;  // usuario confia
      if (rep.userDenials > rep.userOverrides) toolTrustScore -= 5;  // usuario desconfia
      
      if (rep.rollbacks === 0 && rep.calls > 5) toolTrustScore += 5; // sin rollbacks
    } else {
      // Herramienta nueva: confianza base por riesgo
      if (risk === "low") toolTrustScore = 25;
      else if (risk === "medium") toolTrustScore = 20;
      else toolTrustScore = 15;
    }
    
    toolTrustScore = Math.max(0, Math.min(40, toolTrustScore));

    // 2. Workspace Trust (0-25 puntos)
    const ws = this.getWorkspaceTrust(path);
    let workspaceTrustScore = 0;
    
    switch (ws.trust) {
      case "ABSOLUTE": workspaceTrustScore = 25; break;
      case "HIGH": workspaceTrustScore = 20; break;
      case "MEDIUM": workspaceTrustScore = 12; break;
      case "LOW": workspaceTrustScore = 5; break;
      case "NEVER": workspaceTrustScore = 0; break;
    }

    // 3. Policy Trust (0-20 puntos)
    let policyTrustScore = 0;
    let matchedPolicy: string | null = null;
    const policy = this.matchPolicy(toolId, capabilities, path);
    
    if (policy) {
      matchedPolicy = policy.id;
      policyTrustScore = 15; // base: politica existe y cubre
      
      // Si la politica permite hasta este nivel de sensibilidad o mas
      const sensOrder = ["PUBLIC", "INTERNAL", "PRIVATE", "SECRET", "CRITICAL"];
      const policyMax = policy.requireConfirmationAbove;
      if (policyMax) {
        const policyIdx = sensOrder.indexOf(policyMax);
        const currentIdx = sensOrder.indexOf(sensitivity);
        if (currentIdx < policyIdx) policyTrustScore += 5; // muy por debajo del umbral
        else if (currentIdx === policyIdx) policyTrustScore += 2; // en el umbral
      } else {
        policyTrustScore += 5; // sin umbral = confianza total
      }
    } else {
      policyTrustScore = 5; // sin politica, confianza minima
    }
    
    policyTrustScore = Math.min(20, policyTrustScore);

    // 4. History Trust (0-10 puntos)
    const history = this.findSimilarDecisions(toolId, path, sensitivity);
    let historyTrustScore = 0;
    
    if (history.similarCount > 0) {
      historyTrustScore = Math.round(history.approvalRate * 10);
      
      if (history.similarCount > 5) historyTrustScore += 1; // suficiente historial
      if (history.similarCount > 20) historyTrustScore += 1; // mucho historial
    } else {
      historyTrustScore = 5; // sin historial, neutral
    }
    
    historyTrustScore = Math.min(10, historyTrustScore);

    // 5. Session Trust (0-5 puntos)
    let sessionTrustScore = 0;
    
    if (this.currentSession.consecutiveAutoApprovals > 0) sessionTrustScore += 1;
    if (this.currentSession.consecutiveAutoApprovals > 5) sessionTrustScore += 2;
    if (this.currentSession.userOverridesInSession === 0 && 
        this.currentSession.decisionsInSession > 3) sessionTrustScore += 2;
    
    sessionTrustScore = Math.min(5, sessionTrustScore);

    // --- Trust Score Total ---
    const totalScore = toolTrustScore + workspaceTrustScore + policyTrustScore + 
                       historyTrustScore + sessionTrustScore;
    
    // --- Nivel de confianza ---
    let trustLevel: TrustLevel;
    if (totalScore >= 85) trustLevel = "ABSOLUTE";
    else if (totalScore >= 65) trustLevel = "HIGH";
    else if (totalScore >= 40) trustLevel = "MEDIUM";
    else if (totalScore >= 15) trustLevel = "LOW";
    else trustLevel = "NEVER";

    // --- Decision ---
    let shouldAsk: boolean;
    let shouldAutoApprove: boolean;
    let shouldBlock: boolean;
    let reason: string;

    // Regla 1: NEVER siempre bloquea
    if (trustLevel === "NEVER" || ws.trust === "NEVER") {
      shouldAsk = false;
      shouldAutoApprove = false;
      shouldBlock = true;
      reason = `Bloqueado: ruta "${path}" en zona de confianza NEVER (${ws.reason}).`;
    }
    // Regla 2: Politica cubre y sensibilidad por debajo del umbral ? auto
    else if (policy && policy.requireConfirmationAbove) {
      const sensOrder = ["PUBLIC", "INTERNAL", "PRIVATE", "SECRET", "CRITICAL"];
      const policyIdx = sensOrder.indexOf(policy.requireConfirmationAbove);
      const currentIdx = sensOrder.indexOf(sensitivity);
      
      if (currentIdx < policyIdx && trustLevel !== "LOW") {
        shouldAsk = false;
        shouldAutoApprove = true;
        shouldBlock = false;
        reason = `Auto-aprobado: politica "${policy.description}" cubre sensibilidad ${sensitivity} (umbral: ${policy.requireConfirmationAbove}).`;
      } else if (risk === "high") {
        shouldAsk = true;
        shouldAutoApprove = false;
        shouldBlock = false;
        reason = `Confirmacion requerida: alto riesgo (${risk}) en nivel de sensibilidad ${sensitivity}.`;
      } else {
        shouldAsk = trustLevel === "MEDIUM" || trustLevel === "LOW";
        shouldAutoApprove = trustLevel === "HIGH" || trustLevel === "ABSOLUTE";
        shouldBlock = false;
        reason = shouldAutoApprove 
          ? `Auto-aprobado: confianza ${trustLevel} (score: ${totalScore}/100).`
          : `Confirmacion requerida: confianza ${trustLevel} (score: ${totalScore}/100).`;
      }
    }
    // Regla 3: Trust alto + riesgo bajo ? auto
    else if ((trustLevel === "HIGH" || trustLevel === "ABSOLUTE") && risk === "low") {
      shouldAsk = false;
      shouldAutoApprove = true;
      shouldBlock = false;
      reason = `Auto-aprobado: confianza ${trustLevel} (${totalScore}/100) para operacion de bajo riesgo.`;
    }
    // Regla 4: Trust bajo o medio ? preguntar
    else if (trustLevel === "LOW" || trustLevel === "MEDIUM") {
      shouldAsk = true;
      shouldAutoApprove = false;
      shouldBlock = false;
      reason = `Confirmacion requerida: confianza ${trustLevel} (score: ${totalScore}/100).`;
    }
    // Regla 5: Default ? preguntar
    else {
      shouldAsk = true;
      shouldAutoApprove = false;
      shouldBlock = false;
      reason = `Confirmacion requerida por politica default.`;
    }

    return {
      trustScore: totalScore,
      trustLevel,
      toolTrustScore,
      workspaceTrustScore,
      policyTrustScore,
      historyTrustScore,
      sessionTrustScore,
      shouldAsk,
      shouldAutoApprove,
      shouldBlock,
      reason,
      matchedPolicy,
      matchedWorkspaceRule: ws.reason,
      toolReputation: rep,
    };
  }

  // --- Persistencia ---

  private persist(): void {
    try {
      const data = {
        workspaceRules: this.workspaceRules.slice(0, 50), // mantener solo user rules
        toolReputations: Array.from(this.toolReputations.entries()),
        userPolicies: this.userPolicies,
        decisionHistory: this.decisionHistory.slice(-100),
      };
      
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("aglaia_trust_engine", JSON.stringify(data));
      }
    } catch {
      // Silencioso en entornos sin localStorage
    }
  }

  private loadFromStorage(): void {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem("aglaia_trust_engine");
      if (!raw) return;
      
      const data = JSON.parse(raw);
      
      if (data.workspaceRules?.length) {
        // No sobreescribir defaults, solo agregar user rules
        const existing = new Set(this.workspaceRules.map(r => r.pathPattern));
        for (const rule of data.workspaceRules) {
          if (!existing.has(rule.pathPattern)) {
            this.workspaceRules.unshift({ ...rule, createdAt: new Date(rule.createdAt) });
          }
        }
      }
      
      if (data.toolReputations?.length) {
        for (const [id, rep] of data.toolReputations) {
          this.toolReputations.set(id, { ...rep, lastUsed: rep.lastUsed ? new Date(rep.lastUsed) : null, createdAt: new Date(rep.createdAt) });
        }
      }
      
      if (data.userPolicies?.length) {
        // Agregar solo politicas de usuario (no duplicar defaults)
        const defaultIds = new Set(this.userPolicies.map(p => p.id));
        for (const policy of data.userPolicies) {
          if (!defaultIds.has(policy.id)) {
            this.userPolicies.unshift({ ...policy, createdAt: new Date(policy.createdAt), updatedAt: new Date(policy.updatedAt) });
          }
        }
      }
      
      if (data.decisionHistory?.length) {
        this.decisionHistory = data.decisionHistory.map((d: any) => ({
          ...d,
          timestamp: new Date(d.timestamp),
        }));
      }
    } catch {
      // Silencioso
    }
  }

  // --- Reportes ---

  getToolReputations(): ToolReputation[] {
    return Array.from(this.toolReputations.values())
      .sort((a, b) => b.calls - a.calls);
  }

  getWorkspaceRules(): WorkspaceRule[] {
    return [...this.workspaceRules];
  }

  getSessionStats(): TrustSession {
    return { ...this.currentSession };
  }
}

// --- Instancia global ---

export const globalTrustEngine = new TrustEngine();
