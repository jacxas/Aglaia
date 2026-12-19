// AGLAIA OS ï¿½ Permission Engine v2
// Integrado con Trust Engine para decisiones inteligentes, no binarias.
//
// Jerarquia: Trust Engine -> Permission Engine -> Execution Engine
// El Permission Engine YA NO decide por reglas fijas.
// Consulta al Trust Engine que evalua confianza en 5 dimensiones.

import { type RiskLevel } from "./tool-registry.v2";
import { globalTrustEngine, type TrustDecision } from "./trust-engine";

// Tipo local para ToolManifest (compatibilidad con v1 legacy)
interface ToolManifestLike {
  id: string;
  name: string;
  description: string;
  agentOwner: string;
  risk: RiskLevel;
  permissions: string[];
}
import { globalEventBus } from "./event-bus";
import type { SensitivityLevel } from "./policy-engine";

export type PermissionVerdict = "GRANTED" | "REQUIRES_CONSENT" | "REQUIRES_SPECIAL_CLEARANCE" | "FORBIDDEN";

export interface PermissionRequest {
  id: string;
  toolId: string;
  toolName: string;
  agentOwner: string;
  actionSummary: string;
  targetResource: string;
  risk: RiskLevel;
  permissionsRequired: string[];
  timestamp: Date;
}

export interface PermissionEvaluation {
  verdict: PermissionVerdict;
  reason: string;
  request?: PermissionRequest;
  doubleConfirmationRequired: boolean;
  // Trust Engine metadata (nuevo v2)
  trustDecision?: TrustDecision;
}

export class PermissionEngine {
  private grantedSessions: Set<string> = new Set();
  private forbiddenKeywords = [
    "move_money", "transfer_funds", "format_disk_root",
    "rm_rf_root", "leak_private_key", "delete_system32"
  ];

  /**
   * Evalua si una herramienta puede ejecutarse.
   * Delega la decision de confianza al Trust Engine.
   */
  evaluate(
    tool: ToolManifestLike,
    params: Record<string, unknown>
  ): PermissionEvaluation {
    const paramsStr = JSON.stringify(params).toLowerCase();

    // --- 1. Prohibiciones absolutas (no negociables) ---
    if (this.forbiddenKeywords.some(kw =>
      paramsStr.includes(kw) || tool.id.toLowerCase().includes(kw)
    )) {
      globalEventBus.emit("permission.forbidden" as any, {
        toolId: tool.id,
        reason: "Palabra clave prohibida detectada",
      }, "PermissionEngine");

      return {
        verdict: "FORBIDDEN",
        reason: "Operacion terminantemente prohibida por el Covenant (proteccion financiera y del sistema).",
        doubleConfirmationRequired: false,
      };
    }

    // --- 2. Verificar si ya fue concedido en esta sesion ---
    const sessionKey = `${tool.id}:${JSON.stringify(params)}`;
    if (this.grantedSessions.has(sessionKey)) {
      return {
        verdict: "GRANTED",
        reason: "Operacion autorizada previamente en esta sesion.",
        doubleConfirmationRequired: false,
      };
    }

    // --- 3. Consultar al Trust Engine ---
    const path = String(params.path || params.cwd || params.url || ".");
    const sensitivity = (params.sensitivity as SensitivityLevel) || (tool as any).maxSensitivity || "INTERNAL";
    
    // Mapear capacidades (compatibilidad ToolManifest -> Trust Engine)
    const capabilities = (tool as any).capabilities || tool.permissions || [];

    const trustDecision = globalTrustEngine.evaluate(
      tool.id,
      capabilities,
      path,
      sensitivity,
      tool.risk as "low" | "medium" | "high"
    );

    globalEventBus.emit("permission.evaluated" as any, {
      toolId: tool.id,
      trustDecision,
    }, "PermissionEngine");

    // --- 4. Mapear Trust Decision -> Permission Verdict ---

    if (trustDecision.shouldBlock) {
      return {
        verdict: "FORBIDDEN",
        reason: trustDecision.reason,
        doubleConfirmationRequired: false,
        trustDecision,
      };
    }

    if (trustDecision.shouldAutoApprove) {
      // Auto-aprobado: registrar y avanzar
      this.grantedSessions.add(sessionKey);
      
      globalEventBus.emit("permission.auto_granted" as any, {
        toolId: tool.id,
        trustScore: trustDecision.trustScore,
        reason: trustDecision.reason,
      }, "PermissionEngine");

      return {
        verdict: "GRANTED",
        reason: trustDecision.reason,
        doubleConfirmationRequired: false,
        trustDecision,
      };
    }

    if (trustDecision.shouldAsk) {
      // Determinar nivel de confirmacion
      const needsSpecialClearance = 
        tool.risk === "high" && 
        (sensitivity === "SECRET" || sensitivity === "CRITICAL");

      const request = this.createRequest(tool, params, tool.risk);

      globalEventBus.emit("permission.consent_required" as any, {
        request,
        trustDecision,
      }, "PermissionEngine");

      return {
        verdict: needsSpecialClearance ? "REQUIRES_SPECIAL_CLEARANCE" : "REQUIRES_CONSENT",
        reason: trustDecision.reason,
        doubleConfirmationRequired: needsSpecialClearance || tool.risk === "high",
        request,
        trustDecision,
      };
    }

    // Fallback: conceder por default seguro
    return {
      verdict: "GRANTED",
      reason: "Operacion estandar concedida por default.",
      doubleConfirmationRequired: false,
      trustDecision,
    };
  }

  /**
   * Evalua usando ToolManifestV2 (nuevo sistema de tipos).
   * Compatibilidad forward con el nuevo tool system.
   */
  evaluateV2(
    tool: {
      id: string;
      name: string;
      agentOwner: string;
      description: string;
      risk: "low" | "medium" | "high";
      capabilities: string[];
      permissions: string[];
      maxSensitivity: SensitivityLevel;
      requiresApproval: boolean;
    },
    params: Record<string, unknown>
  ): PermissionEvaluation {
    // Convertir a formato v1 para reutilizar logica
    const v1Tool = {
      id: tool.id,
      name: tool.name,
      description: tool.description,
      agentOwner: tool.agentOwner,
      execution: "local" as const,
      capabilities: tool.capabilities,
      permissions: tool.permissions,
      risk: tool.risk,
      handler: async (_p: Record<string, unknown>) => ({} as Record<string, unknown>),
      maxSensitivity: tool.maxSensitivity,
    } as any as ToolManifestLike;

    return this.evaluate(v1Tool, params);
  }

  /** Otorga permiso de sesion y registra en Trust Engine */
  grant(request: PermissionRequest, userApproved: boolean = true): void {
    const key = `${request.toolId}:${JSON.stringify({ path: request.targetResource })}`;
    this.grantedSessions.add(key);

    // Informar al Trust Engine para aprendizaje
    if (userApproved) {
      globalTrustEngine.recordUserOverride(request.toolId, true);
    }

    globalEventBus.emit("permission.granted" as any, {
      requestId: request.id,
      toolId: request.toolId,
      userApproved,
    }, "PermissionEngine");
  }

  /** El usuario rechaza explicitamente */
  deny(request: PermissionRequest): void {
    globalTrustEngine.recordUserOverride(request.toolId, false);
    
    globalEventBus.emit("permission.denied" as any, {
      requestId: request.id,
      toolId: request.toolId,
    }, "PermissionEngine");
  }

  /** Revoca todos los permisos de sesion */
  revokeAll(): void {
    this.grantedSessions.clear();
    globalTrustEngine.resetSession();
    globalEventBus.emit("permission.revoked_all" as any, {}, "PermissionEngine");
  }

  /** Obtiene estadisticas de confianza para una herramienta */
  getToolTrust(toolId: string) {
    return globalTrustEngine.getOrCreateToolReputation(toolId);
  }

  private createRequest(
    tool: ToolManifestLike,
    params: Record<string, unknown>,
    effectiveRisk: RiskLevel
  ): PermissionRequest {
    return {
      id: crypto.randomUUID?.() ?? Math.random().toString(36).substring(2, 9),
      toolId: tool.id,
      toolName: tool.name,
      agentOwner: tool.agentOwner,
      actionSummary: tool.description,
      targetResource: String(
        params.path || params.query || params.command || "Recurso del sistema"
      ),
      risk: effectiveRisk,
      permissionsRequired: tool.permissions,
      timestamp: new Date(),
    };
  }
}

export const globalPermissionEngine = new PermissionEngine();
