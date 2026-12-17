/**
 * Optional runtime extensions for `MemoryAgent` and `ReasonerEngine`.
 *
 * These augment the existing classes with async methods that use the new
 * `embeddingProvider` and `llmPlanner` modules. The original sync methods
 * (`insertVectorFact`, `queryVectorVault`, `generatePlan`) are untouched,
 * so existing tests and code keep working unchanged.
 *
 * Usage:
 *
 *   // At server startup, after `import`ing the kernel:
 *   import './orbiterKernelExtensions';
 *
 *   // Then anywhere in your code:
 *   const memory = new MemoryAgent();
 *   await memory.insertVectorFactAsync('some semantic fact', { category: 'x' });
 *   const hits = await memory.queryVectorVaultAsync('some semantic query');
 *
 *   const reasoner = new ReasonerEngine(bus, desktop, memory, perms);
 *   const { steps, source } = await reasoner.generateLlmPlan(goal, sessionId);
 *
 * The augmentation is idempotent: importing this module multiple times has
 * no additional effect.
 *
 * Why prototype augmentation instead of subclassing?
 *   - The kernel constructs these classes directly in many places; subclassing
 *     would require refactoring every call site.
 *   - The methods are additive (new names, no overrides), so there's no
 *     Liskov violation.
 *   - It's a single import line in `server.ts` to opt in.
 */
import { MemoryAgent, ReasonerEngine, type ReasonerStep } from './orbiter_kernel';
import { embedWithFallback, getEmbeddingProvider } from './embeddingProvider';
import { generateLlmPlan as generateLlmPlanImpl, type LlmPlanResult } from './llmPlanner';

// ---------------------------------------------------------------------------
// Type augmentation (so TypeScript sees the new methods)
// ---------------------------------------------------------------------------

declare module './orbiter_kernel' {
  interface MemoryAgent {
    insertVectorFactAsync(text: string, metadata?: Record<string, any>): Promise<{
      text: string;
      embedding: number[];
      metadata: Record<string, any>;
      usedFallback: boolean;
    }>;
    queryVectorVaultAsync(
      queryText: string,
      threshold?: number
    ): Promise<Array<{ text: string; similarity: number; metadata: any; usedFallback: boolean }>>;
    getEmbeddingProviderInfo(): import('./embeddingProvider').EmbeddingProviderInfo;
  }

  interface ReasonerEngine {
    generateLlmPlan(goal: string, sessionId: string): Promise<LlmPlanResult>;
  }
}

// ---------------------------------------------------------------------------
// MemoryAgent extensions
// ---------------------------------------------------------------------------

const memoryAugmented = Symbol('aglaia.memoryAugmented');

if (!(MemoryAgent.prototype as any)[memoryAugmented]) {
  (MemoryAgent.prototype as any)[memoryAugmented] = true;

  (MemoryAgent.prototype as any).insertVectorFactAsync = async function (
    this: MemoryAgent,
    text: string,
    metadata: Record<string, any> = {}
  ) {
    const { vector, usedFallback } = await embedWithFallback(text);
    // Reuse the existing sync method to push the new vector with the
    // char-frequency fallback, then replace the embedding with the real
    // one. This keeps the vectorVault array consistent without reaching
    // into private fields directly.
    const inserted = this.insertVectorFact(text, metadata);
    // The last entry in the vault is the one we just inserted (push semantics).
    // Replace its embedding with the real vector.
    const vault = this.getVectorVault();
    const last = vault[vault.length - 1];
    if (last === inserted) {
      (last as any).embedding = vector;
    }
    return { ...inserted, usedFallback };
  };

  (MemoryAgent.prototype as any).queryVectorVaultAsync = async function (
    this: MemoryAgent,
    queryText: string,
    threshold = 0.5
  ) {
    const { vector: queryEmbedding, usedFallback } = await embedWithFallback(queryText);
    const vault = this.getVectorVault();

    // If the query used the fallback (char-frequency) but the stored vectors
    // were computed with a real provider, the similarity scores will be
    // meaningless. We surface this via `usedFallback` so the UI can warn.
    return vault
      .map((entry: any) => ({
        text: entry.text,
        similarity: this.calculateCosineSimilarity(queryEmbedding, entry.embedding),
        metadata: entry.metadata,
        usedFallback,
      }))
      .filter((item: any) => item.similarity >= threshold)
      .sort((a: any, b: any) => b.similarity - a.similarity);
  };

  (MemoryAgent.prototype as any).getEmbeddingProviderInfo = function (this: MemoryAgent) {
    return getEmbeddingProvider().info();
  };
}

// ---------------------------------------------------------------------------
// ReasonerEngine extensions
// ---------------------------------------------------------------------------

const reasonerAugmented = Symbol('aglaia.reasonerAugmented');

if (!(ReasonerEngine.prototype as any)[reasonerAugmented]) {
  (ReasonerEngine.prototype as any)[reasonerAugmented] = true;

  (ReasonerEngine.prototype as any).generateLlmPlan = async function (
    this: ReasonerEngine,
    goal: string,
    sessionId: string
  ): Promise<LlmPlanResult> {
    // We reach into the private desktopAgent reference via `any` because the
    // constructor signature stores it as `private readonly desktopAgent`.
    // This is acceptable for an extension module; a future refactor would
    // expose a `getDesktopAgent()` accessor.
    const desktopAgent = (this as any).desktopAgent;
    if (!desktopAgent || typeof desktopAgent.listTools !== 'function') {
      // No desktop agent wired up; fall back to the sync heuristic.
      return {
        steps: this.generatePlan(goal, sessionId),
        source: 'fallback',
        provider: 'heuristic',
        error: 'No DesktopAgent available on this ReasonerEngine',
      };
    }
    return generateLlmPlanImpl(goal, sessionId, desktopAgent, this.generatePlan.bind(this));
  };
}

// Re-export the augmented types so consumers can `import type { MemoryAgent } from './orbiterKernelExtensions'` if desired.
export type { MemoryAgent, ReasonerEngine, ReasonerStep };
