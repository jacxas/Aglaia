import fs from "fs";
import path from "path";
import crypto from "crypto";
import dns from "dns";

export interface ModelAdapterEntry {
  url: string;
  filename?: string;
  sha256?: string;
  sizeBytes?: number;
  description?: string;
}

// ─── Hardening SSRF (2026-12-20) ───
// Antes /api/models/manifest y /api/models/download aceptaban URL arbitrarias:
// un caller autenticado podía hacer fetch a 169.254.169.254 (metadata cloud),
// 127.0.0.1:<puerto interno> o rangos privados, y leer la respuesta. Además el
// check del HF_TOKEN usaba endsWith("huggingface.co"), que acepta dominios
// falsos como evilhuggingface.co (fuga de token).

const ALLOW_PRIVATE_MODEL_HOSTS = process.env.AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS === "1";

function isPrivateIpv4(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 0 || a === 10 || a === 127) return true;           // 0.0.0.0/8, 10/8, loopback
  if (a === 169 && b === 254) return true;                      // link-local (metadata cloud)
  if (a === 172 && b >= 16 && b <= 31) return true;             // 172.16/12
  if (a === 192 && b === 168) return true;                      // 192.168/16
  if (a === 100 && b >= 64 && b <= 127) return true;            // CGNAT 100.64/10
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd")) return true; // loopback, unspecified, ULA fc00::/7
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // link-local fe80::/10
  // IPv4-mapped (::ffff:10.0.0.1)
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(lower);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return false;
}

/** Hostname de Hugging Face exacto o subdominio (NO sufijos falsables). */
export function isHuggingFaceHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "huggingface.co" || h.endsWith(".huggingface.co");
}

/**
 * Valida que la URL sea http(s), sin userinfo y con hostname público.
 * Resuelve DNS y bloquea IPs privadas/loopback/link-local. Lanza con motivo
 * explícito. Override para laboratorios locales: AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS=1.
 */
export async function assertPublicHttpUrl(rawUrl: string, label: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`${label}: URL inválida: ${rawUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label}: solo se permiten esquemas http/https (recibido: ${parsed.protocol}).`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label}: URL con credenciales embebidas no permitida.`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error(`${label}: URL sin hostname.`);
  }
  if (ALLOW_PRIVATE_MODEL_HOSTS) return parsed;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new Error(`${label}: host interno bloqueado por seguridad SSRF (${host}). Usa AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS=1 si es intencional.`);
  }
  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(host, { all: true, verbatim: true });
  } catch (err: any) {
    throw new Error(`${label}: no se pudo resolver el hostname '${host}': ${err.message}`);
  }
  for (const addr of addresses) {
    if (addr.family === 4 && isPrivateIpv4(addr.address)) {
      throw new Error(`${label}: host privado bloqueado por seguridad SSRF (${host} → ${addr.address}).`);
    }
    if (addr.family === 6 && isPrivateIpv6(addr.address)) {
      throw new Error(`${label}: host privado bloqueado por seguridad SSRF (${host} → ${addr.address}).`);
    }
  }
  return parsed;
}

export interface ModelManifest {
  version: string;
  base_model?: ModelAdapterEntry;
  adapters: Record<string, ModelAdapterEntry>;
}

export interface DownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  status: "downloading" | "verifying" | "completed" | "cached" | "error";
  filePath?: string;
  error?: string;
}

// ─── Hardening SSRF 2026-12-21: revalidación en cada redirect ───
// fetch(redirect:"follow") solo valida la URL inicial: un servidor público
// atacante puede redirigir a http://169.254.169.254/ o 127.0.0.1:<puerto>
// y el guard no revalidaría el destino. fetchGuarded sigue los redirects
// manualmente y revalida cada hop con assertPublicHttpUrl.
const MAX_REDIRECTS = 5;

async function fetchGuarded(rawUrl: string, init: RequestInit, label: string): Promise<Response> {
  let currentUrl = rawUrl;
  const baseHeaders = new Headers(init.headers as HeadersInit | undefined);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = await assertPublicHttpUrl(currentUrl, label);
    // Copia por hop: el token de Hugging Face no debe viajar a hosts que no
    // son HF (un redirect hacia un tercero no debe recibir credenciales), y
    // cada llamada debe conservar los headers que le corresponden.
    const hopHeaders = new Headers(baseHeaders);
    if (!isHuggingFaceHost(parsed.hostname)) hopHeaders.delete("Authorization");
    const res = await fetch(parsed, { ...init, headers: hopHeaders, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return res; // 3xx sin Location: devolver tal cual
      try {
        await res.arrayBuffer(); // liberar el socket antes de seguir
      } catch {}
      currentUrl = new URL(location, parsed).toString();
      continue;
    }
    return res;
  }
  throw new Error(`${label}: demasiados redirects (>${MAX_REDIRECTS}).`);
}

export function getModelsDir(): string {
  const dir = process.env.MODELS_DIR
    ? path.resolve(process.env.MODELS_DIR)
    : path.join(process.cwd(), "models");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Hardening 2026-12-21: /api/engine/start aceptaba modelPath/loraPath
 * arbitrarios del disco (solo validaba existencia). Por defecto solo se
 * permiten archivos dentro del directorio de modelos (MODELS_DIR o ./models).
 * Override explícito: AGLAIA_ALLOW_ANY_MODEL_PATH=1.
 */
export function assertModelPathInModelsDir(candidate: string, label = "modelPath"): string {
  const resolved = path.resolve(candidate);
  if (process.env.AGLAIA_ALLOW_ANY_MODEL_PATH === "1") return resolved;
  const modelsDir = getModelsDir();
  const rel = path.relative(modelsDir, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(
      `${label} debe estar dentro del directorio de modelos (${modelsDir}). ` +
      "Usa AGLAIA_ALLOW_ANY_MODEL_PATH=1 si realmente querés permitir rutas arbitrarias."
    );
  }
  return resolved;
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

export async function fetchManifest(manifestUrl?: string): Promise<ModelManifest> {
  const url = manifestUrl || process.env.MODEL_MANIFEST_URL;
  if (!url) {
    throw new Error("MODEL_MANIFEST_URL is not configured and no manifestUrl was provided.");
  }

  const headers: Record<string, string> = {};
  await assertPublicHttpUrl(url, "Manifest");
  const manifestHostname = new URL(url).hostname;
  if (process.env.HF_TOKEN && isHuggingFaceHost(manifestHostname)) {
    headers["Authorization"] = `Bearer ${process.env.HF_TOKEN}`;
  }

  const res = await fetchGuarded(url, { headers }, "Manifest");
  if (!res.ok) {
    throw new Error(`Failed to fetch manifest (${res.status}): ${res.statusText}`);
  }
  return (await res.json()) as ModelManifest;
}

export function listCachedModels(): Array<{ name: string; sizeBytes: number; path: string }> {
  const dir = getModelsDir();
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && !e.name.endsWith(".part"))
    .map((e) => {
      const fullPath = path.join(dir, e.name);
      const stat = fs.statSync(fullPath);
      return { name: e.name, sizeBytes: stat.size, path: fullPath };
    });
}

export async function downloadWithResume(params: {
  url: string;
  filename: string;
  expectedSha256?: string;
  chunkSizeBytes?: number;
  maxSizeBytes?: number; // límite de seguridad: 10 GB por defecto
  onProgress?: (p: DownloadProgress) => void;
}): Promise<{ filePath: string; cached: boolean; sha256: string }> {
  const {
    url,
    filename,
    expectedSha256,
    chunkSizeBytes = 1024 * 1024, // 1 MB chunks
    maxSizeBytes = 10 * 1024 * 1024 * 1024, // 10 GB límite por defecto
    onProgress,
  } = params;

  const safeName = path.basename(filename);
  if (safeName !== filename || safeName.startsWith(".")) {
    throw new Error(`Filename inseguro para descarga de modelo: '${filename}'.`);
  }
  const destPath = path.join(getModelsDir(), safeName);
  const partPath = `${destPath}.part`;

  // 1. Check if already cached and valid
  if (fs.existsSync(destPath)) {
    const existingHash = await computeFileSha256(destPath);
    if (!expectedSha256 || existingHash.toLowerCase() === expectedSha256.toLowerCase()) {
      onProgress?.({
        downloadedBytes: fs.statSync(destPath).size,
        totalBytes: fs.statSync(destPath).size,
        percent: 100,
        status: "cached",
        filePath: destPath,
      });
      return { filePath: destPath, cached: true, sha256: existingHash };
    }
    // Hash mismatch: remove corrupted file
    fs.unlinkSync(destPath);
  }

  await assertPublicHttpUrl(url, "Descarga");
  const downloadHostname = new URL(url).hostname;

  const authHeaders: Record<string, string> = {};
  if (process.env.HF_TOKEN && isHuggingFaceHost(downloadHostname)) {
    authHeaders["Authorization"] = `Bearer ${process.env.HF_TOKEN}`;
  }

  // 2. Probe total size with HEAD
  let totalBytes: number | null = null;
  let supportsRange = false;
  try {
    const headRes = await fetchGuarded(url, { method: "HEAD", headers: authHeaders }, "Descarga");
    const len = headRes.headers.get("content-length");
    if (len) totalBytes = Number(len);
    supportsRange = headRes.headers.get("accept-ranges") === "bytes";
  } catch {
    // Fallback to single-stream GET if HEAD fails
  }

  if (totalBytes !== null && totalBytes > maxSizeBytes) {
    throw new Error(
      `El archivo excede el tamaño máximo permitido (${(maxSizeBytes / 1024 / 1024 / 1024).toFixed(1)} GB): ${(totalBytes / 1024 / 1024 / 1024).toFixed(2)} GB`
    );
  }

  let downloadedBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;

  if (supportsRange && totalBytes && totalBytes > 0) {
    // Chunked Range download with resume
    while (downloadedBytes < totalBytes) {
      const end = Math.min(downloadedBytes + chunkSizeBytes - 1, totalBytes - 1);
      const res = await fetchGuarded(url, {
        headers: {
          ...authHeaders,
          Range: `bytes=${downloadedBytes}-${end}`,
        },
      }, "Descarga");

      if (!res.ok && res.status !== 206) {
        throw new Error(`Chunk download failed (${res.status}): ${res.statusText}`);
      }

      const buf = Buffer.from(await res.arrayBuffer());
      fs.appendFileSync(partPath, buf);
      downloadedBytes += buf.length;

      onProgress?.({
        downloadedBytes,
        totalBytes,
        percent: Math.round((downloadedBytes / totalBytes) * 100),
        status: "downloading",
      });
    }
  } else {
    // Single-stream fallback
    const res = await fetchGuarded(url, { headers: authHeaders }, "Descarga");
    if (!res.ok) {
      throw new Error(`Download failed (${res.status}): ${res.statusText}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(partPath, buf);
    downloadedBytes = buf.length;
    totalBytes = buf.length;
    onProgress?.({
      downloadedBytes,
      totalBytes,
      percent: 100,
      status: "downloading",
    });
  }

  // 3. Verify SHA-256
  onProgress?.({
    downloadedBytes,
    totalBytes,
    percent: 100,
    status: "verifying",
  });

  const actualHash = await computeFileSha256(partPath);
  if (expectedSha256 && actualHash.toLowerCase() !== expectedSha256.toLowerCase()) {
    fs.unlinkSync(partPath);
    throw new Error(`SHA-256 mismatch: expected ${expectedSha256}, got ${actualHash}`);
  }

  fs.renameSync(partPath, destPath);
  onProgress?.({
    downloadedBytes,
    totalBytes,
    percent: 100,
    status: "completed",
    filePath: destPath,
  });

  return { filePath: destPath, cached: false, sha256: actualHash };
}
