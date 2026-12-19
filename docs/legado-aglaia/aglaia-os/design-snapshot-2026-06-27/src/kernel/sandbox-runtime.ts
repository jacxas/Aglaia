// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Sandbox Runtime (Quinto estado: SANDBOX)
// Ejecuta binarios sospechosos en: VM / Docker / Windows Sandbox / contenedor aislado
// ═══════════════════════════════════════════════════════════════════════════════

import { globalEventBus } from './event-bus';

export type SandboxBackend = 'docker' | 'windows_sandbox' | 'firecracker_vm' | 'wasi';

export interface SandboxJob {
  id: string;
  binaryPath: string;
  args: string[];
  backend: SandboxBackend;
  timeoutMs: number;
  network: 'none' | 'egress_filtered' | 'full';
}

export interface SandboxResult {
  jobId: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  isolated: boolean;
}

export class SandboxRuntime {
  async spawn(job: SandboxJob): Promise<SandboxResult> {
    globalEventBus.emit('sandbox.spawned', {
      id: job.id,
      backend: job.backend,
      binary: job.binaryPath,
      network: job.network,
    }, 'SandboxRuntime');

    // Simulación determinista — en producción conectaría con Docker Engine / Windows Sandbox API
    await new Promise(r => setTimeout(r, 900 + Math.random()*600));

    const result: SandboxResult = {
      jobId: job.id,
      exitCode: 0,
      stdout: `[SANDBOX ${job.backend.toUpperCase()}] Ejecutado: ${job.binaryPath} ${job.args.join(' ')}\n→ Aislamiento de red: ${job.network}\n→ FS virtualizado: /sandbox/root\n→ Sin acceso a credenciales del host.`,
      stderr: '',
      durationMs: 1250,
      isolated: true,
    };

    globalEventBus.emit('sandbox.destroyed', { jobId: job.id, exitCode: 0 }, 'SandboxRuntime');
    return result;
  }

  listBackends(): { id: SandboxBackend; label: string; available: boolean }[] {
    return [
      { id: 'docker', label: 'Docker (Linux Containers)', available: true },
      { id: 'windows_sandbox', label: 'Windows Sandbox (Hyper-V)', available: true },
      { id: 'firecracker_vm', label: 'Firecracker microVM', available: false },
      { id: 'wasi', label: 'WASI / Wasmtime', available: true },
    ];
  }
}

export const globalSandboxRuntime = new SandboxRuntime();
