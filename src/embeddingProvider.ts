/**
 * Embedding provider for the MemoryAgent's vector vault.
 *
 * Replaces the legacy `calculateCharFrequencyEmbedding` heuristic with real
 * semantic embeddings, while keeping the character-frequency fallback so the
 * system still works offline / unconfigured.
 *
 * Resolution order (controlled by env vars, mirrors `llmProvider.ts`):
 *   1. `LLM_PROVIDER=openai-compatible`  -> POST {LLM_BASE_URL}/embeddings
 *      (works with Ollama, LM Studio, vLLM, OpenRouter, OpenAI itself).
 *   2. `GEMINI_API_KEY` present          -> Google Generative AI
 *      `text-embedding-004` (or `GEMINI_EMBEDDING_MODEL` override).
 *   3. None of the above                 -> char-frequency fallback (offline).
 *
 * All paths return a fixed-dimension `number[]` so the cosine similarity in
 * `orbiter_kernel.MemoryAgent` keeps working unchanged. When switching
 * providers at runtime, call `clearEmbeddingCache()` once to invalidate the
 * in-memory cache — vectors from different providers are NOT comparable.
 */
import { getLlmStatus } from './llmProvider';

const CHAR_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CHAR_DIM = CHAR_ALPHABET.length; // 36
const GEMINI_DEFAULT_DIM = 768; // text-embedding-004 output dim

export interface EmbeddingProviderInfo {
  provider: 'gemini' | 'openai-compatible' | 'char-frequency-fallback';
  model: string;
  dimension: number;
  baseUrl?: string;
  configured: boolean;
}

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  info(): EmbeddingProviderInfo;
}

/**
 * Deterministic, dependency-free character-frequency embedding used as the
 * offline fallback. This is the *exact* algorithm previously baked into
 * `MemoryAgent.calculateCharFrequencyEmbedding`, kept here verbatim so
 * existing seeded vectors and the unit tests that depend on it keep working.
 */
export function charFrequencyEmbedding(text: string): number[] {
  const counts = new Array(CHAR_DIM).fill(0);
  const cleanText = text.toLowerCase();
  for (let i = 0; i < cleanText.length; i++) {
    const idx = CHAR_ALPHABET.indexOf(cleanText[i]);
    if (idx !== -1) counts[idx]++;
  }
  const magnitude = Math.sqrt(counts.reduce((sum, val) => sum + val * val, 0)) || 1;
  return counts.map((val) => val / magnitude);
}

// ---------------------------------------------------------------------------
// Provider implementations
// ---------------------------------------------------------------------------

class CharFrequencyProvider implements EmbeddingProvider {
  embed(text: string): Promise<number[]> {
    return Promise.resolve(charFrequencyEmbedding(text));
  }
  info(): EmbeddingProviderInfo {
    return {
      provider: 'char-frequency-fallback',
      model: 'char-freq-36',
      dimension: CHAR_DIM,
      configured: true,
    };
  }
}

class GeminiEmbeddingProvider implements EmbeddingProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly dimension: number;
  private readonly cache = new Map<string, number[]>();

  constructor(apiKey: string, model = 'text-embedding-004', dimension = GEMINI_DEFAULT_DIM) {
    this.apiKey = apiKey;
    this.model = model;
    this.dimension = dimension;
  }

  async embed(text: string): Promise<number[]> {
    const trimmed = text?.trim() ?? '';
    if (!trimmed) return new Array(this.dimension).fill(0);
    const cached = this.cache.get(trimmed);
    if (cached) return cached;

    // Truncate to a sane limit; embedding APIs charge per token and most
    // reject inputs longer than ~2K tokens.
    const truncated = trimmed.length > 8000 ? trimmed.slice(0, 8000) : trimmed;

    // Hardening 2026-12-21: API key por header (x-goog-api-key) en vez de
    // query string `?key=…` para no filtrarla en logs de proxies/APM.
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:embedContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        content: { parts: [{ text: truncated }] },
        taskType: 'RETRIEVAL_DOCUMENT',
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini embedContent error ${res.status}: ${errText}`);
    }

    const data: any = await res.json();
    const vector: number[] | undefined = data?.embedding?.values;
    if (!Array.isArray(vector) || vector.length === 0) {
      throw new Error('Gemini embedContent returned no vector');
    }

    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(trimmed, vector);
    return vector;
  }

  info(): EmbeddingProviderInfo {
    return {
      provider: 'gemini',
      model: this.model,
      dimension: this.dimension,
      configured: true,
    };
  }
}

class OpenAICompatibleEmbeddingProvider implements EmbeddingProvider {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly cache = new Map<string, number[]>();

  constructor(baseUrl: string, apiKey: string, model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.model = model;
  }

  async embed(text: string): Promise<number[]> {
    const trimmed = text?.trim() ?? '';
    if (!trimmed) return [];
    const cached = this.cache.get(trimmed);
    if (cached) return cached;

    const truncated = trimmed.length > 8000 ? trimmed.slice(0, 8000) : trimmed;

    const res = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: this.model, input: truncated }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenAI-compatible /embeddings error ${res.status}: ${errText}`);
    }

    const data: any = await res.json();
    const vector: number[] | undefined = data?.data?.[0]?.embedding;
    if (!Array.isArray(vector) || vector.length === 0) {
      throw new Error('OpenAI-compatible /embeddings returned no vector');
    }

    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(trimmed, vector);
    return vector;
  }

  info(): EmbeddingProviderInfo {
    return {
      provider: 'openai-compatible',
      model: this.model,
      dimension: 0, // unknown until first call; not all backends document it
      baseUrl: this.baseUrl,
      configured: true,
    };
  }
}

// ---------------------------------------------------------------------------
// Singleton resolver
// ---------------------------------------------------------------------------

let cachedProvider: EmbeddingProvider | null = null;
let cachedKey = '';

function providerKey(): string {
  const status = getLlmStatus();
  return `${status.provider}|${status.model}|${status.baseUrl || ''}|${status.configured}`;
}

/**
 * Returns the active embedding provider, instantiating it on first use (or
 * when the env-driven configuration has changed since the last call).
 */
export function getEmbeddingProvider(): EmbeddingProvider {
  const key = providerKey();
  if (cachedProvider && cachedKey === key) return cachedProvider;

  const status = getLlmStatus();

  if (status.provider === 'openai-compatible' && status.baseUrl) {
    cachedProvider = new OpenAICompatibleEmbeddingProvider(
      status.baseUrl,
      process.env.LLM_API_KEY || 'not-needed',
      process.env.LLM_EMBEDDING_MODEL || 'nomic-embed-text'
    );
  } else if (process.env.GEMINI_API_KEY?.trim()) {
    cachedProvider = new GeminiEmbeddingProvider(
      process.env.GEMINI_API_KEY.trim(),
      process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004'
    );
  } else {
    cachedProvider = new CharFrequencyProvider();
  }

  cachedKey = key;
  return cachedProvider;
}

/**
 * Clears the singleton cache. Call this after changing env vars at runtime
 * (mostly useful for tests and the LocalEnginePanel UI).
 */
export function clearEmbeddingProviderCache(): void {
  cachedProvider = null;
  cachedKey = '';
}

/**
 * Convenience helper that always falls back to char-frequency if the active
 * provider fails. Used by `MemoryAgent.insertVectorFactAsync` so that a
 * transient network error doesn't break the embedding write.
 */
export async function embedWithFallback(text: string): Promise<{ vector: number[]; usedFallback: boolean }> {
  const provider = getEmbeddingProvider();
  try {
    const vector = await provider.embed(text);
    if (vector.length > 0) return { vector, usedFallback: false };
  } catch (err) {
    // Fall through to char-frequency fallback.
    // eslint-disable-next-line no-console
    console.warn(`[embeddingProvider] embed failed, using char-frequency fallback:`, (err as Error).message);
  }
  return { vector: charFrequencyEmbedding(text), usedFallback: true };
}
