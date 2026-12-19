// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Audit Ledger (Blockchain Interno — Inmutabilidad por Hash-Chain)
// "Cada evento: hash(previous) + hash(current). Nadie puede modificar sin romper cadena."
// ═══════════════════════════════════════════════════════════════════════════════

import { globalEventBus } from './event-bus';

export interface AuditBlock {
  index: number;
  timestamp: number;
  eventType: string;
  payload: unknown;
  previousHash: string;
  hash: string;
  nonce: number;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback simple (no criptográfico) para entornos sin SubtleCrypto
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h.toString(16).padStart(64, '0');
}

export class AuditLedger {
  private chain: AuditBlock[] = [];
  private initializing: Promise<void>;

  constructor() {
    this.initializing = this.initGenesis();
  }

  private async initGenesis(): Promise<void> {
    const genesisPayload = { msg: 'AGLAIA OS — Genesis Block', covenant: 'aglaia-covenant-v2.0' };
    const genesisStr = JSON.stringify(genesisPayload);
    const hash = await sha256Hex('0' + genesisStr + '0');
    this.chain.push({
      index: 0,
      timestamp: Date.now(),
      eventType: 'ledger.genesis',
      payload: genesisPayload,
      previousHash: '0'.repeat(64),
      hash,
      nonce: 0,
    });
  }

  async append(eventType: string, payload: unknown): Promise<AuditBlock> {
    await this.initializing;
    const previous = this.chain[this.chain.length - 1];
    const index = previous.index + 1;
    const timestamp = Date.now();
    const base = `${previous.hash}|${index}|${timestamp}|${eventType}|${JSON.stringify(payload)}`;
    const hash = await sha256Hex(base + '|0');
    const block: AuditBlock = {
      index,
      timestamp,
      eventType,
      payload,
      previousHash: previous.hash,
      hash,
      nonce: 0,
    };
    this.chain.push(block);
    globalEventBus.emit('audit.created', { index, eventType, hash: hash.slice(0, 16) + '…' }, 'AuditLedger');
    return block;
  }

  async verifyChain(): Promise<{ valid: boolean; brokenAt?: number }> {
    await this.initializing;
    for (let i = 1; i < this.chain.length; i++) {
      const curr = this.chain[i];
      const prev = this.chain[i - 1];
      if (curr.previousHash !== prev.hash) {
        return { valid: false, brokenAt: i };
      }
      const recomputed = await sha256Hex(`${prev.hash}|${curr.index}|${curr.timestamp}|${curr.eventType}|${JSON.stringify(curr.payload)}|${curr.nonce}`);
      if (recomputed !== curr.hash) {
        return { valid: false, brokenAt: i };
      }
    }
    return { valid: true };
  }

  getChain(): AuditBlock[] {
    return [...this.chain];
  }

  getLatestHashShort(): string {
    if (this.chain.length === 0) return '—';
    return this.chain[this.chain.length - 1].hash.slice(0, 12) + '…';
  }
}

export const globalAuditLedger = new AuditLedger();
