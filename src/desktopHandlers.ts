/**
 * Real, sandboxed handlers for the DesktopAgent's filesystem and terminal
 * tools. These replace the stub handlers in `orbiter_kernel.ts` that
 * returned hardcoded strings.
 *
 * Security model:
 *
 *   desktop.fs.read
 *     - The file path is resolved against the workspace root (passed via
 *       `context.workspacePath`). Any attempt to escape the workspace via
 *       `..` segments or absolute paths is rejected.
 *     - Symlinks that resolve outside the workspace are rejected.
 *     - File size is capped at `MAX_READ_BYTES` (1 MiB) to avoid OOM.
 *     - Only regular files are read; directories, devices, sockets, etc.
 *       are rejected.
 *
 *   desktop.terminal.execute
 *     - The command runs in a subprocess with `cwd` fixed to the workspace
 *       root and a strict `env` blocklist (no `GEMINI_API_KEY`,
 *       `LLM_API_KEY`, `*_TOKEN`, `*_SECRET`, `*_PASSWORD`).
 *     - Hard wall-clock timeout of `MAX_TIMEOUT_MS` (60s) regardless of
 *       what the caller requests.
 *     - stdout/stderr are truncated at `MAX_OUTPUT_BYTES` (256 KiB each).
 *     - A deny-list of destructive patterns is checked *before* spawning.
 *       This is defence-in-depth: the PermissionEngine already vetoes most
 *       of these at the policy layer.
 *
 * These handlers never throw on user-facing errors; they return structured
 * results that the ReasonerEngine can serialize into `observation`.
 *
 * When `process.env.AGLAIA_REAL_HANDLERS !== '1'`, the stub handlers in
 * `orbiter_kernel.ts` keep running. This lets existing tests and demos
 * work unchanged while letting operators opt into the real handlers via
 * a single env flag.
 */
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import type { ToolManifest } from './orbiter_kernel';

const execAsync = promisify(exec);

const MAX_READ_BYTES = 1 * 1024 * 1024; // 1 MiB
const MAX_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 256 * 1024; // 256 KiB per stream

const DESTRUCTIVE_COMMAND_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\brm\s+-rf\b/i, label: 'rm -rf' },
  { regex: /\bmkfs\b/i, label: 'mkfs' },
  { regex: /\bdd\s+if=/i, label: 'dd' },
  { regex: /\bshutdown\b/i, label: 'shutdown' },
  { regex: /\breboot\b/i, label: 'reboot' },
  { regex: /\bhalt\b/i, label: 'halt' },
  { regex: /:\(\)\s*\{/, label: 'fork_bomb' },
  { regex: /\bchmod\s+777\b/i, label: 'chmod 777' },
  { regex: /\b>\s*\/dev\/sd[a-z]/i, label: 'write_to_block_device' },
  { regex: /\bcurl\b.+\|\s*(sh|bash|zsh)\b/i, label: 'curl_pipe_shell' },
  { regex: /\bwget\b.+\|\s*(sh|bash|zsh)\b/i, label: 'wget_pipe_shell' },
];

const ENV_BLOCKLIST_REGEX = /(API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|PRIVATE_KEY)$/i;

// ---------------------------------------------------------------------------
// Workspace path resolution
// ---------------------------------------------------------------------------

type PathResolutionOk = { ok: true; abs: string };
type PathResolutionErr = { ok: false; reason: string };
type PathResolution = PathResolutionOk | PathResolutionErr;

function resolveWorkspacePath(workspacePath: string, filePath: string): PathResolution {
  if (!workspacePath || !path.isAbsolute(workspacePath)) {
    return { ok: false, reason: `Workspace path must be absolute (got: '${workspacePath}').` };
  }
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return { ok: false, reason: 'filePath is required.' };
  }

  const resolved = path.resolve(workspacePath, filePath);

  // Path traversal check: resolved path must be inside the workspace.
  const normalizedWorkspace = path.normalize(workspacePath);
  const relative = path.relative(normalizedWorkspace, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return { ok: false, reason: `Path traversal blocked: '${filePath}' escapes the workspace.` };
  }

  return { ok: true, abs: resolved };
}

async function isSymlinkEscaping(target: string, workspace: string): Promise<boolean> {
  try {
    const realTarget = await fs.promises.realpath(target);
    const realWorkspace = await fs.promises.realpath(workspace);
    const relative = path.relative(realWorkspace, realTarget);
    return relative.startsWith('..') || path.isAbsolute(relative);
  } catch {
    return false; // File doesn't exist or other error; let the caller handle it.
  }
}

// ---------------------------------------------------------------------------
// desktop.fs.read — real handler
// ---------------------------------------------------------------------------

export async function realFsReadHandler(
  input: { filePath: string },
  context: { workspacePath?: string } | undefined
): Promise<{ success: boolean; content?: string; sizeBytes?: number; error?: string }> {
  const workspacePath = context?.workspacePath || process.cwd();
  const resolution = resolveWorkspacePath(workspacePath, input.filePath);
  if (resolution.ok === false) {
    return { success: false, error: resolution.reason };
  }

  const abs = resolution.abs;

  // Hardening 2026-12-20: lstat + check ANTES de leer. Un symlink preexistente
  // que apunte fuera del workspace haría que readFile lo siguiera.
  let stat: fs.Stats;
  try {
    stat = await fs.promises.lstat(abs);
  } catch (err: any) {
    return { success: false, error: `File not found: ${err.message}` };
  }

  if (stat.isSymbolicLink()) {
    if (await isSymlinkEscaping(abs, workspacePath)) {
      return { success: false, error: `Symlink '${input.filePath}' escapes the workspace.` };
    }
  }

  if (!stat.isFile()) {
    return { success: false, error: `Not a regular file: '${input.filePath}' (type: ${stat.isDirectory() ? 'directory' : 'other'}).` };
  }

  if (stat.size > MAX_READ_BYTES) {
    return { success: false, error: `File too large: ${stat.size} bytes (max ${MAX_READ_BYTES}).` };
  }

  try {
    const content = await fs.promises.readFile(abs, 'utf8');
    return { success: true, content, sizeBytes: Buffer.byteLength(content) };
  } catch (err: any) {
    return { success: false, error: `Read failed: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// desktop.terminal.execute — real handler
// ---------------------------------------------------------------------------

function sanitizeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (ENV_BLOCKLIST_REGEX.test(key)) continue;
    if (key === 'GEMINI_API_KEY' || key === 'LLM_API_KEY' || key === 'HF_TOKEN') continue;
    clean[key] = value;
  }
  return clean;
}

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_BYTES) return text;
  return text.slice(0, MAX_OUTPUT_BYTES) + `\n... [truncated at ${MAX_OUTPUT_BYTES} bytes]`;
}

export async function realTerminalExecuteHandler(
  input: { command: string; timeoutMs?: number },
  context: { workspacePath?: string; isOnline?: boolean; hasGpu?: boolean; strictSovereignty?: boolean } | undefined
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const command = typeof input?.command === 'string' ? input.command.trim() : '';
  if (!command) {
    return { exitCode: 2, stdout: '', stderr: 'Empty command.' };
  }

  // Defense-in-depth: the PermissionEngine already blocks these at policy
  // level, but we re-check here so a misconfigured policy can never result
  // in actual destructive execution.
  for (const pattern of DESTRUCTIVE_COMMAND_PATTERNS) {
    if (pattern.regex.test(command)) {
      return {
        exitCode: 126,
        stdout: '',
        stderr: `Sovereign Sandbox Veto: command matched blocked pattern '${pattern.label}'.`,
      };
    }
  }

  const workspacePath = context?.workspacePath || process.cwd();
  const requestedTimeout = typeof input.timeoutMs === 'number' ? input.timeoutMs : 30_000;
  const timeoutMs = Math.max(1_000, Math.min(requestedTimeout, MAX_TIMEOUT_MS));
  const cleanEnv = sanitizeEnv(process.env);

  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd: workspacePath,
      env: cleanEnv,
      timeout: timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES * 2,
      shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh',
      windowsHide: true,
    });

    return {
      exitCode: 0,
      stdout: truncateOutput(stdout || ''),
      stderr: truncateOutput(stderr || ''),
    };
  } catch (err: any) {
    // `exec` rejects on non-zero exit codes AND on signal/timeout. We normalize
    // all of them into a structured result so the ReasonerEngine can re-plan.
    const exitCode =
      typeof err.code === 'number'
        ? err.code
        : err.killed
        ? 124 // Standard timeout exit code.
        : 1;

    return {
      exitCode,
      stdout: truncateOutput(err.stdout || ''),
      stderr: truncateOutput(err.stderr || err.message || ''),
    };
  }
}

// ---------------------------------------------------------------------------
// desktop.fs.write — real handler (used by the auto-heal step too)
// ---------------------------------------------------------------------------

export async function realFsWriteHandler(
  input: { filePath: string; content: string },
  context: { workspacePath?: string } | undefined
): Promise<{ success: boolean; bytesWritten?: number; error?: string }> {
  const workspacePath = context?.workspacePath || process.cwd();
  const resolution = resolveWorkspacePath(workspacePath, input.filePath);
  if (resolution.ok === false) return { success: false, error: resolution.reason };

  const abs = resolution.abs;
  const content = typeof input.content === 'string' ? input.content : String(input.content ?? '');

  if (Buffer.byteLength(content) > MAX_READ_BYTES) {
    return { success: false, error: `Content too large (${Buffer.byteLength(content)} bytes, max ${MAX_READ_BYTES}).` };
  }

  // Hardening 2026-12-20: un symlink preexistente que apunte fuera del
  // workspace haría que writeFile lo siguiera. Mismo check que en read.
  if (await isSymlinkEscaping(abs, workspacePath)) {
    return { success: false, error: `Symlink '${input.filePath}' escapes the workspace.` };
  }

  try {
    await fs.promises.mkdir(path.dirname(abs), { recursive: true });
    await fs.promises.writeFile(abs, content, 'utf8');
    return { success: true, bytesWritten: Buffer.byteLength(content) };
  } catch (err: any) {
    return { success: false, error: `Write failed: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// listDirectory — real handler (hardening 2026-12-20: la tool 'listDirectory'
// estaba anunciada en el Tool Registry y el Capability Graph pero el dispatcher
// no tenía implementación: "Unsupported tool").
// ---------------------------------------------------------------------------

const MAX_LIST_ENTRIES = 500;

export async function realFsListHandler(
  input: { dirPath: string },
  context: { workspacePath?: string } | undefined
): Promise<{ success: boolean; path?: string; entries?: Array<{ name: string; type: 'file' | 'directory' | 'other'; sizeBytes?: number }>; count?: number; error?: string }> {
  const workspacePath = context?.workspacePath || process.cwd();
  const resolution = resolveWorkspacePath(workspacePath, input.dirPath || '.');
  if (resolution.ok === false) {
    return { success: false, error: resolution.reason };
  }

  const abs = resolution.abs;

  if (await isSymlinkEscaping(abs, workspacePath)) {
    return { success: false, error: `Symlink '${input.dirPath}' escapes the workspace.` };
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.lstat(abs);
  } catch (err: any) {
    return { success: false, error: `Directory not found: ${err.message}` };
  }

  if (!stat.isDirectory()) {
    return { success: false, error: `Not a directory: '${input.dirPath}'.` };
  }

  try {
    const dirents = await fs.promises.readdir(abs, { withFileTypes: true });
    const entries: Array<{ name: string; type: 'file' | 'directory' | 'other'; sizeBytes?: number }> =
      dirents.slice(0, MAX_LIST_ENTRIES).map((d) => {
        const type: 'file' | 'directory' | 'other' = d.isFile() ? 'file' : d.isDirectory() ? 'directory' : 'other';
        return { name: d.name, type };
      });
    // Tamaños best-effort para archivos (cap 500); sin stat para directorios.
    for (const e of entries) {
      if (e.type !== 'file') continue;
      try {
        e.sizeBytes = (await fs.promises.stat(path.join(abs, e.name))).size;
      } catch {
        // stat puede fallar por condiciones de carrera; se omite el tamaño.
      }
    }
    return {
      success: true,
      path: input.dirPath || '.',
      entries,
      count: dirents.length,
    };
  } catch (err: any) {
    return { success: false, error: `List failed: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// Patcher: replaces the stub handlers on a DesktopAgent instance.
// ---------------------------------------------------------------------------

/**
 * Replaces the stub handlers in a `DesktopAgent` with the real, sandboxed
 * implementations defined above. Only `desktop.fs.read`, `desktop.fs.write`,
 * and `desktop.terminal.execute` are patched; other registered tools are
 * left untouched.
 *
 * Call this once at server startup, guarded by `process.env.AGLAIA_REAL_HANDLERS === '1'`.
 */
export function patchDesktopAgentWithRealHandlers(agent: {
  getTool: (name: string) => ToolManifest | undefined;
}): { patched: string[]; skipped: string[] } {
  const patched: string[] = [];
  const skipped: string[] = [];

  const targets: Array<{ name: string; handler: ToolManifest['handler'] }> = [
    { name: 'desktop.fs.read', handler: realFsReadHandler as ToolManifest['handler'] },
    { name: 'desktop.fs.write', handler: realFsWriteHandler as ToolManifest['handler'] },
    { name: 'desktop.terminal.execute', handler: realTerminalExecuteHandler as ToolManifest['handler'] },
  ];

  for (const target of targets) {
    const tool = agent.getTool(target.name);
    if (!tool) {
      skipped.push(target.name);
      continue;
    }
    // ToolManifest.handler is read-only in the type, but the actual instance
    // is a plain object so we can override it.
    (tool as any).handler = target.handler;
    patched.push(target.name);
  }

  return { patched, skipped };
}
