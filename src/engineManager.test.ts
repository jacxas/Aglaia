import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import path from "path";
import { ChildProcess } from "child_process";
import { LocalEngine } from "./engineManager";

const hoisted = vi.hoisted(() => ({
  mockSpawn: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock("child_process", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    spawn: hoisted.mockSpawn,
  };
});

const binDir = path.join(process.cwd(), "bin");
const binPath = path.join(binDir, "llama-server");
const modelPath = "/tmp/aglaia-test-model.gguf";
const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.clearAllMocks();

  // Ensure bin directory and binary exist
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(binPath, "");
  fs.writeFileSync(modelPath, "fake model content");

  globalThis.fetch = hoisted.mockFetch as any;

  hoisted.mockSpawn.mockReturnValue({
    pid: 1234,
    killed: false,
    kill: vi.fn(),
    on: vi.fn(),
    stdout: { on: vi.fn() },
    stderr: { on: vi.fn() },
  } as unknown as ChildProcess);

  hoisted.mockFetch.mockResolvedValue({
    ok: true,
    json: vi.fn().mockResolvedValue({ status: "ok" }),
  } as any);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();

  // Cleanup test artifacts
  try { fs.unlinkSync(binPath); } catch {}
  try { fs.unlinkSync(modelPath); } catch {}
  try { fs.rmdirSync(binDir); } catch {}
});

describe("LocalEngine", () => {
  it("getStatus reports not running when no process", () => {
    const engine = new LocalEngine(8080, "llama-server");
    const status = engine.getStatus();
    expect(status.running).toBe(false);
    expect(status.port).toBe(8080);
    expect(status.baseUrl).toBe("http://127.0.0.1:8080/v1");
    expect(status.binaryExists).toBe(true);
  });

  it("start throws when binary does not exist", async () => {
    fs.unlinkSync(binPath);
    const engine = new LocalEngine(8080, "llama-server");
    await expect(engine.start(modelPath)).rejects.toThrow(/not found at/);
  });

  it("start throws when model does not exist", async () => {
    const engine = new LocalEngine(8080, "llama-server");
    await expect(engine.start("/tmp/nonexistent-model.gguf")).rejects.toThrow(
      /Model file not found/
    );
  });

  it("start spawns llama-server with correct args and returns baseUrl", async () => {
    const engine = new LocalEngine(8080, "llama-server");
    const baseUrl = await engine.start(modelPath);

    expect(hoisted.mockSpawn).toHaveBeenCalledTimes(1);
    const [bin, args] = hoisted.mockSpawn.mock.calls[0];
    expect(bin).toContain("llama-server");
    expect(args).toContain("--model");
    expect(args).toContain(modelPath);
    expect(args).toContain("--port");
    expect(args).toContain("8080");
    expect(args).toContain("--jinja");
    expect(args).toContain("--no-webui");
    expect(baseUrl).toBe("http://127.0.0.1:8080/v1");
  });

  it("start passes --lora when provided", async () => {
    const loraPath = "/tmp/aglaia-test-lora.gguf";
    fs.writeFileSync(loraPath, "fake lora");
    try {
      const engine = new LocalEngine(8080, "llama-server");
      await engine.start(modelPath, loraPath);

      const [, args] = hoisted.mockSpawn.mock.calls[0];
      expect(args).toContain("--lora");
      expect(args).toContain(loraPath);
    } finally {
      try { fs.unlinkSync(loraPath); } catch {}
    }
  });

  it("start calls /health before resolving", async () => {
    const engine = new LocalEngine(8080, "llama-server");
    await engine.start(modelPath);

    expect(hoisted.mockFetch).toHaveBeenCalledWith("http://127.0.0.1:8080/health");
  });

  it("start throws if the spawned process exits before ready", async () => {
    hoisted.mockFetch.mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({ status: "loading" }),
    } as any);

    // Override the mock return value so the process is already dead
    hoisted.mockSpawn.mockReturnValue({
      pid: 1234,
      killed: true,
      kill: vi.fn(),
      on: vi.fn(),
      stdout: { on: vi.fn() },
      stderr: { on: vi.fn() },
    } as unknown as ChildProcess);

    const engine = new LocalEngine(8080, "llama-server");
    await expect(engine.start(modelPath)).rejects.toThrow(
      /exited before becoming ready|Timed out/
    );
  });

  it("stop kills the process and clears state", async () => {
    const engine = new LocalEngine(8080, "llama-server");
    await engine.start(modelPath);

    const proc = hoisted.mockSpawn.mock.results[0].value as any;
    await engine.stop();

    expect(proc.kill).toHaveBeenCalledWith("SIGTERM");
    const status = engine.getStatus();
    expect(status.running).toBe(false);
    expect(status.modelPath).toBeUndefined();
    expect(status.loraPath).toBeUndefined();
  });

  it("getStatus reports binaryExists correctly", () => {
    const engine = new LocalEngine(8080, "llama-server");
    expect(engine.getStatus().binaryExists).toBe(true);

    fs.unlinkSync(binPath);
    expect(engine.getStatus().binaryExists).toBe(false);
  });
});
