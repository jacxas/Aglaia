// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Orb Router (Aurum/Grafito Gate v2)
// "No decide herramientas. Simplemente refleja visualmente lo que está pasando.
//  Planner → piensa | Policy → autoriza | Orb → enruta | Runtime → ejecuta"
// ═══════════════════════════════════════════════════════════════════════════════

import { globalEventBus } from './event-bus';

export type OrbVisualState = 
  | 'gold_liquid'      // Oro — conectado / Cloud
  | 'graphite'         // Grafito — local hermético
  | 'bronze_sealed'    // Bronce — esperando permiso
  | 'opal_iridescent'  // Ópalo — completado con éxito
  | 'red_error'        // Rojo — error / bloqueado
  | 'divided'          // Bifrontal — dividido
  | 'sandbox_purple';  // NUEVO: Sandbox — ejecución aislada

export type OrbMode = 'GRAPHITE' | 'GOLD' | 'BIFRONTAL' | 'BLOCKED' | 'SANDBOX';

export interface OrbNodeContext {
  nodeId: string | number;
  stepLabel: string;
  mode: OrbMode;
  reason: string;
  sensitivity?: 'PUBLIC'|'INTERNAL'|'PRIVATE'|'SECRET'|'CRITICAL';
}

export interface OrbTransitionEvent {
  from: OrbVisualState;
  to: OrbVisualState;
  mode: OrbMode;
  nodeContext?: OrbNodeContext;
  reason: string;
  ms: number;
}

export class OrbRouter {
  private currentVisualState: OrbVisualState = 'gold_liquid';
  private currentMode: OrbMode = 'GOLD';
  private nodeHistory: OrbNodeContext[] = [];

  route(node: OrbNodeContext): OrbVisualState {
    const targetVisual = this.modeToVisual(node.mode);
    
    if (targetVisual !== this.currentVisualState) {
      const transition: OrbTransitionEvent = {
        from: this.currentVisualState,
        to: targetVisual,
        mode: node.mode,
        nodeContext: node,
        reason: node.reason,
        ms: 520,
      };

      globalEventBus.emit('orb.changed', transition, 'OrbRouter', String(node.nodeId));
      this.currentVisualState = targetVisual;
      this.currentMode = node.mode;
    }

    this.nodeHistory.push(node);
    if (this.nodeHistory.length > 120) this.nodeHistory.shift();
    return this.currentVisualState;
  }

  private modeToVisual(mode: OrbMode): OrbVisualState {
    switch(mode) {
      case 'GRAPHITE': return 'graphite';
      case 'GOLD': return 'gold_liquid';
      case 'BIFRONTAL': return 'divided';
      case 'SANDBOX': return 'sandbox_purple';
      case 'BLOCKED': return 'bronze_sealed';
      default: return 'gold_liquid';
    }
  }

  seal(message: string, _severity: 'neutral'|'warning'|'imperative' = 'warning'): void {
    this.currentVisualState = 'bronze_sealed';
    globalEventBus.emit('orb.changed', {
      from: this.currentVisualState,
      to: 'bronze_sealed' as OrbVisualState,
      mode: 'BLOCKED' as OrbMode,
      reason: message,
      ms: 300,
    }, 'OrbRouter');
  }

  complete(successMessage = 'Orquestación completada con éxito aristocrático.'): OrbVisualState {
    this.currentVisualState = 'opal_iridescent';
    globalEventBus.emit('orb.changed', {
      from: this.currentVisualState,
      to: 'opal_iridescent',
      mode: 'GOLD',
      reason: successMessage,
      ms: 900,
    }, 'OrbRouter');
    return this.currentVisualState;
  }

  error(reason: string): OrbVisualState {
    this.currentVisualState = 'red_error';
    globalEventBus.emit('orb.changed', {
      from: this.currentVisualState,
      to: 'red_error',
      mode: 'BLOCKED',
      reason,
      ms: 200,
    }, 'OrbRouter');
    return this.currentVisualState;
  }

  getCurrentState(): { visual: OrbVisualState; mode: OrbMode } {
    return { visual: this.currentVisualState, mode: this.currentMode };
  }

  getNodeHistory(): OrbNodeContext[] {
    return [...this.nodeHistory];
  }
}

export const globalOrbRouter = new OrbRouter();
