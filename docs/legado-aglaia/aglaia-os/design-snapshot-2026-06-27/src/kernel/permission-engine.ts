// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v1
// Componente 2: Permission Engine (Motor de Consentimiento y Soberanía)
// ═══════════════════════════════════════════════════════════════════════════════

import { type RiskLevel, type ToolManifest } from './tool-registry';

export type PermissionVerdict = 'GRANTED' | 'REQUIRES_CONSENT' | 'REQUIRES_SPECIAL_CLEARANCE' | 'FORBIDDEN';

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
}

export class PermissionEngine {
  private grantedSessions: Set<string> = new Set();
  private forbiddenKeywords = ['move_money', 'transfer_funds', 'format_disk_root', 'rm_rf_root', 'leak_private_key'];

  constructor() {
    // Motor de permisos inicializado
  }

  /**
   * Evalúa si una herramienta con parámetros dados puede ejecutarse de inmediato
   * o si requiere autorización háptica (sello dorado) del usuario.
   */
  evaluate(tool: ToolManifest, params: Record<string, unknown>): PermissionEvaluation {
    const paramsStr = JSON.stringify(params).toLowerCase();

    // 1. Verificar prohibiciones absolutas
    if (this.forbiddenKeywords.some(kw => paramsStr.includes(kw) || tool.id.toLowerCase().includes(kw))) {
      return {
        verdict: 'FORBIDDEN',
        reason: 'La operación está terminantemente prohibida por las leyes del Covenant (Protección financiera y del sistema).',
        doubleConfirmationRequired: false
      };
    }

    // 2. Verificar riesgo bajo (Acciones de solo lectura local)
    if (tool.risk === 'low' && tool.execution === 'local') {
      return {
        verdict: 'GRANTED',
        reason: 'Operación de bajo riesgo y lectura local. Concedido de forma inmediata.',
        doubleConfirmationRequired: false
      };
    }

    // 3. Verificar ejecución de binarios o salida a internet con secretos
    const isExe = paramsStr.includes('.exe') || paramsStr.includes('.sh') || tool.permissions.includes('code_execute');
    const isNetwork = tool.execution === 'remote' || tool.permissions.includes('internet_access');

    if (isExe && isNetwork) {
      return {
        verdict: 'REQUIRES_SPECIAL_CLEARANCE',
        reason: 'Ejecución de binarios combinada con acceso a la red. Requiere autorización especial de nivel aristocrático.',
        doubleConfirmationRequired: true,
        request: this.createRequest(tool, params, 'high')
      };
    }

    // 4. Verificar riesgo alto o modificaciones mutantes
    if (tool.risk === 'high' || tool.permissions.some(p => p.includes('write') || p.includes('delete') || p.includes('commit'))) {
      const isGrantedAlready = this.grantedSessions.has(`${tool.id}:${JSON.stringify(params)}`);
      if (isGrantedAlready) {
        return {
          verdict: 'GRANTED',
          reason: 'Operación mutante autorizada previamente en esta sesión de razonamiento.',
          doubleConfirmationRequired: false
        };
      }

      return {
        verdict: 'REQUIRES_CONSENT',
        reason: `La herramienta "${tool.name}" solicita realizar cambios permanentes o mutar recursos en [${params.path || params.query || tool.id}].`,
        doubleConfirmationRequired: tool.risk === 'high',
        request: this.createRequest(tool, params, tool.risk)
      };
    }

    // Riesgo medio por defecto
    return {
      verdict: 'GRANTED',
      reason: 'Operación estándar en sandbox. Concedido.',
      doubleConfirmationRequired: false
    };
  }

  /** Otorga permiso de sesión a una solicitud confirmada */
  grant(request: PermissionRequest): void {
    this.grantedSessions.add(`${request.toolId}:${JSON.stringify({ path: request.targetResource })}`);
  }

  /** Revoca todos los permisos de sesión */
  revokeAll(): void {
    this.grantedSessions.clear();
  }

  private createRequest(tool: ToolManifest, params: Record<string, unknown>, effectiveRisk: RiskLevel): PermissionRequest {
    return {
      id: crypto.randomUUID?.() ?? Math.random().toString(36).substring(2, 9),
      toolId: tool.id,
      toolName: tool.name,
      agentOwner: tool.agentOwner,
      actionSummary: tool.description,
      targetResource: String(params.path || params.query || params.command || 'Recurso del sistema'),
      risk: effectiveRisk,
      permissionsRequired: tool.permissions,
      timestamp: new Date()
    };
  }
}

export const globalPermissionEngine = new PermissionEngine();
