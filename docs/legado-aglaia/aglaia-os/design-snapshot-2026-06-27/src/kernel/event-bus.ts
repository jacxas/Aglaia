// ═══════════════════════════════════════════════════════════════════════════════
// AGLAIA OS / CLAWS OS — Kernel v2
// Event Bus (Sistema de Eventos Desacoplado)
// "Todo por eventos. Nunca llamadas directas. La UI escucha eventos, no pregunta estados."
// ═══════════════════════════════════════════════════════════════════════════════

export type KernelEventType =
  | 'planner.created'
  | 'planner.updated'
  | 'planner.finished'
  | 'permission.requested'
  | 'permission.granted'
  | 'permission.denied'
  | 'tool.started'
  | 'tool.finished'
  | 'tool.failed'
  | 'orb.changed'
  | 'memory.updated'
  | 'audit.created'
  | 'capability.discovered'
  | 'redaction.applied'
  | 'sandbox.spawned'
  | 'sandbox.destroyed';

export interface KernelEvent<T = unknown> {
  id: string;
  type: KernelEventType;
  timestamp: number;
  source: string;
  payload: T;
  correlationId?: string;
}

export type EventListener<T = unknown> = (event: KernelEvent<T>) => void;

export class EventBus {
  private listeners = new Map<KernelEventType | '*', Set<EventListener>>();
  private history: KernelEvent[] = [];
  private maxHistory = 500;

  emit<T>(type: KernelEventType, payload: T, source: string, correlationId?: string): KernelEvent<T> {
    const event: KernelEvent<T> = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2),
      type,
      timestamp: Date.now(),
      source,
      payload,
      correlationId,
    };
    this.history.unshift(event);
    if (this.history.length > this.maxHistory) this.history.pop();

    // Notify specific listeners
    this.listeners.get(type)?.forEach(fn => { try { fn(event); } catch(e){ console.error(e); } });
    // Notify wildcard listeners
    this.listeners.get('*')?.forEach(fn => { try { fn(event); } catch(e){ console.error(e); } });
    return event;
  }

  on<T>(type: KernelEventType | '*', listener: EventListener<T>): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener as EventListener);
    return () => this.listeners.get(type)!.delete(listener as EventListener);
  }

  getHistory(filter?: KernelEventType): KernelEvent[] {
    return filter ? this.history.filter(e => e.type === filter) : [...this.history];
  }

  clear(): void {
    this.history = [];
  }
}

export const globalEventBus = new EventBus();
