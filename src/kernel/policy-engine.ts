// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Policy Engine (Separado del Orbiter — Solo autoriza, NO ejecuta ni enruta)
// Jerarquía: Planner → Capability Engine → Policy Engine → Orb Router → Runtime
// ═══════════════════════════════════════════════════════════════════════════════

import { globalEventBus } from './event-bus';

export type SensitivityLevel = 'PUBLIC' | 'INTERNAL' | 'PRIVATE' | 'SECRET' | 'CRITICAL';

export interface DataClassification {
  level: SensitivityLevel;
  detectedSignals: string[];
  confidence: number;
}

export interface PolicyDecision {
  allowed: boolean;
  maxAllowedSensitivity: SensitivityLevel;
  requiresApproval: boolean;
  requiresSpecialClearance: boolean;
  reason: string;
  redactionRequired: boolean;
}

export const SENSITIVITY_ORDER: Record<SensitivityLevel, number> = {
  PUBLIC: 0,
  INTERNAL: 1,
  PRIVATE: 2,
  SECRET: 3,
  CRITICAL: 4,
};

/**
 * Devuelve el nivel MÁS sensible de los dos. El caller nunca puede bajar la
 * clasificación declarando una sensibilidad menor (hardening 2026-12-20:
 * antes un `params.sensitivity = "PUBLIC"` inyectado por el cliente anulaba
 * la clasificación real y bypassaba el bloqueo CRITICAL).
 */
export function strongestSensitivity(a?: SensitivityLevel, b?: SensitivityLevel): SensitivityLevel {
  if (a && b) return SENSITIVITY_ORDER[a] >= SENSITIVITY_ORDER[b] ? a : b;
  return a ?? b ?? 'PUBLIC';
}

export class PolicyEngine {

  classify(text: string, filePaths: string[] = []): DataClassification {
    const lower = text.toLowerCase();
    const signals: string[] = [];
    let level: SensitivityLevel = 'PUBLIC';

    const checks: [SensitivityLevel, RegExp[], string[]][] = [
      ['CRITICAL', [
        /id_rsa/, /private_key/, /BEGIN RSA PRIVATE KEY/,
        /sk_live_[a-zA-Z0-9]+/, /ghp_[a-zA-Z0-9]{36}/,
        /aws_secret_access_key/i,
        /sk-ant-[A-Za-z0-9_-]{10,}/, /sk-proj-[A-Za-z0-9_-]{10,}/,
        /AIza[A-Za-z0-9_-]{30,}/, /github_pat_[A-Za-z0-9_]{20,}/, /glpat-[A-Za-z0-9_-]{15,}/
      ], ['id_rsa / private_key', 'private_key', 'RSA PRIVATE KEY block', 'Stripe Live Secret Key', 'GitHub PAT', 'AWS Secret Key', 'Anthropic API Key', 'OpenAI Project Key', 'Google API Key', 'GitHub fine-grained PAT', 'GitLab PAT']],
      ['SECRET', [
        /\.env\b/, /secrets\.json/, /credentials\.json/,
        /password\s*[:=]/i, /postgres:\/\//, /mongodb:\/\//
      ], ['.env / secrets.json', 'Database credentials string']],
      ['PRIVATE', [
        /C:\\Users\\[A-Za-z]+/, /\/home\/[a-z]+/,
        /StripeClient/, /billing/i
      ], ['Local user paths', 'Billing / Stripe module reference']],
      ['INTERNAL', [
        /internal/i, /proprietary/i, /acme/i, /carlos/i
      ], ['Organization internal identifiers']],
    ];

    for (const [lvl, patterns, labels] of checks) {
      patterns.forEach((re, idx) => {
        if (re.test(text) || re.test(lower)) {
          if (SENSITIVITY_ORDER[lvl] > SENSITIVITY_ORDER[level]) level = lvl;
          const label = labels[idx] || String(re);
          if (!signals.includes(label)) signals.push(label);
        }
      });
    }

    // File path sensitivity escalation
    for (const p of filePaths) {
      const lp = p.toLowerCase();
      if (lp.includes('santuario') || lp.includes('secret') || lp.includes('.key') || lp.includes('.pem')) {
        if (SENSITIVITY_ORDER['CRITICAL'] > SENSITIVITY_ORDER[level]) level = 'CRITICAL';
        signals.push(`sensitive path: ${p.split('/').pop()}`);
      }
    }

    const confidence = signals.length === 0 ? 0.96 : Math.min(0.6 + signals.length * 0.12, 0.99);

    const result: DataClassification = { level, detectedSignals: signals, confidence };
    globalEventBus.emit('memory.updated', { kind: 'policy_classification', result }, 'PolicyEngine');
    return result;
  }

  evaluate(
    requestedSensitivity: SensitivityLevel,
    toolMaxSensitivity: SensitivityLevel,
    risk: 'low' | 'medium' | 'high',
    needsInternet: boolean
  ): PolicyDecision {
    const reqOrd = SENSITIVITY_ORDER[requestedSensitivity];
    const toolOrd = SENSITIVITY_ORDER[toolMaxSensitivity];

    // Tool cannot handle this sensitivity
    if (reqOrd > toolOrd) {
      const decision: PolicyDecision = {
        allowed: false,
        maxAllowedSensitivity: toolMaxSensitivity,
        requiresApproval: false,
        requiresSpecialClearance: false,
        reason: `La herramienta solo admite hasta ${toolMaxSensitivity}. Datos clasificados como ${requestedSensitivity} — Denegado por el Covenant.`,
        redactionRequired: true,
      };
      globalEventBus.emit('permission.denied', decision, 'PolicyEngine');
      return decision;
    }

    // CRITICAL / SECRET never leaves local without explicit consent
    if ((requestedSensitivity === 'CRITICAL' || requestedSensitivity === 'SECRET') && needsInternet) {
      const decision: PolicyDecision = {
        allowed: true,
        maxAllowedSensitivity: toolMaxSensitivity,
        requiresApproval: true,
        requiresSpecialClearance: requestedSensitivity === 'CRITICAL',
        reason: `Materia ${requestedSensitivity} detectada. Red restringida. Se requiere sello del Covenant para atravesar frontera.`,
        redactionRequired: true,
      };
      globalEventBus.emit('permission.requested', decision, 'PolicyEngine');
      return decision;
    }

    const decision: PolicyDecision = {
      allowed: true,
      maxAllowedSensitivity: toolMaxSensitivity,
      requiresApproval: risk === 'high' || (risk === 'medium' && reqOrd >= SENSITIVITY_ORDER.PRIVATE),
      requiresSpecialClearance: risk === 'high' && reqOrd >= SENSITIVITY_ORDER.SECRET,
      reason: `Política aprobada. Sensibilidad ${requestedSensitivity} ≤ capacidad ${toolMaxSensitivity}. Riesgo: ${risk}.`,
      redactionRequired: needsInternet && reqOrd >= SENSITIVITY_ORDER.PRIVATE,
    };

    if (decision.requiresApproval) {
      globalEventBus.emit('permission.requested', decision, 'PolicyEngine');
    }
    return decision;
  }

  canEscalate(from: SensitivityLevel, to: SensitivityLevel): boolean {
    return SENSITIVITY_ORDER[to] <= SENSITIVITY_ORDER[from] + 1;
  }
}

export const globalPolicyEngine = new PolicyEngine();
