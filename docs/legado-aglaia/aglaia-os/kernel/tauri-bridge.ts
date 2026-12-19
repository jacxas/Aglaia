// ═══════════════════════════════════════════════════════════════════════════════
// AGLAIA OS — Tauri Bridge
// Capa TypeScript que encapsula la comunicación con los comandos Rust backend.
//
// Por qué existe este archivo:
//   - Los handlers de los agentes NO deben saber que Tauri existe.
//   - Si mañana migramos a Electron o a un servidor, solo se cambia este archivo.
//   - Es la capa de abstracción: frontend nunca habla directo con Rust.
// ═══════════════════════════════════════════════════════════════════════════════

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Invoca un comando Tauri o fallback a mock si estamos en navegador (dev web) */
async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(cmd, args);
  }
  // Fallback para desarrollo en navegador (sin Tauri)
  console.warn(`[TauriBridge] Comando "${cmd}" ejecutado en modo mock (no Tauri).`);
  return mockFallback(cmd, args) as T;
}

// ─── Resultados tipados que devuelven los comandos Rust ───────────────────────

export interface FsResult {
  ok: boolean;
  path: string;
  content?: string;
  error?: string;
  size?: number;
}

export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exit_code?: number;
  command: string;
}

// ─── API pública — lo que los agentes usan ────────────────────────────────────

/** Lee el contenido de un archivo del filesystem real. */
export async function fsRead(path: string): Promise<FsResult> {
  return invoke<FsResult>('fs_read', { path });
}

/** Escribe contenido en un archivo. Crea directorios padres si hace falta. */
export async function fsWrite(path: string, content: string): Promise<FsResult> {
  return invoke<FsResult>('fs_write', { path, content });
}

/** Lista el contenido de un directorio. */
export async function fsListDir(path: string): Promise<FsResult> {
  return invoke<FsResult>('fs_list_dir', { path });
}

/** Ejecuta un comando en la terminal del sistema operativo. */
export async function terminalRun(command: string, cwd?: string): Promise<ExecResult> {
  return invoke<ExecResult>('terminal_run', { command, cwd: cwd || null });
}

/** Obtiene el directorio home del usuario. */
export async function fsHome(): Promise<string> {
  return invoke<string>('fs_home');
}

// ─── Fallbacks mock para desarrollo web sin Tauri ───────────────────────────

function mockFallback(cmd: string, args?: Record<string, unknown>): unknown {
  switch (cmd) {
    case 'fs_read':
      return {
        ok: true,
        path: String(args?.path || '~/archivo.txt'),
        content: `[MOCK] Contenido de ${args?.path}\n\nNota: esto es un fallback de desarrollo web. Ejecuta con "pnpm tauri:dev" para acceso real al filesystem.`,
        size: 128,
      };
    case 'fs_write':
      return { ok: true, path: String(args?.path), size: Number((args?.content as string || '').length) };
    case 'fs_list_dir':
      return {
        ok: true,
        path: String(args?.path || '~'),
        content: 'dir/src\ndir/kernel\ndir/agents\nfile/App.tsx\nfile/main.tsx\nfile/package.json',
        size: 6,
      };
    case 'terminal_run':
      return {
        ok: true,
        stdout: `[MOCK] Salida de: ${args?.command}\nSovereignUser: Aglaia_Admin (modo desarrollo web)`,
        stderr: '',
        exit_code: 0,
        command: String(args?.command),
      };
    case 'fs_home':
      return 'C:\\Users\\JACXAS';
    default:
      return { ok: false, error: `Comando desconocido: ${cmd}` };
  }
}
