import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { computeFileSha256, getModelsDir, listCachedModels } from "./modelLoader";

describe("modelLoader", () => {
  let tmpDir: string;
  let originalModelsDir: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aglaia-models-"));
    originalModelsDir = process.env.MODELS_DIR;
    process.env.MODELS_DIR = tmpDir;
  });

  afterEach(() => {
    if (originalModelsDir !== undefined) {
      process.env.MODELS_DIR = originalModelsDir;
    } else {
      delete process.env.MODELS_DIR;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("getModelsDir creates the directory if missing", () => {
    const dir = getModelsDir();
    expect(dir).toBe(tmpDir);
    expect(fs.existsSync(dir)).toBe(true);
  });

  it("listCachedModels returns empty array for empty dir", () => {
    expect(listCachedModels()).toEqual([]);
  });

  it("listCachedModels lists files with size and ignores .part files", () => {
    fs.writeFileSync(path.join(tmpDir, "model.gguf"), "hello world");
    fs.writeFileSync(path.join(tmpDir, "model.gguf.part"), "partial");

    const models = listCachedModels();
    expect(models).toHaveLength(1);
    expect(models[0].name).toBe("model.gguf");
    expect(models[0].sizeBytes).toBe("hello world".length);
    expect(models[0].path).toBe(path.join(tmpDir, "model.gguf"));
  });

  it("computeFileSha256 returns a deterministic hash", async () => {
    const filePath = path.join(tmpDir, "test.txt");
    fs.writeFileSync(filePath, "Aglaia test content");

    const hash = await computeFileSha256(filePath);
    expect(hash).toBeDefined();
    expect(typeof hash).toBe("string");
    expect(hash.length).toBe(64); // SHA-256 hex

    // Same content, same hash
    const hash2 = await computeFileSha256(filePath);
    expect(hash2).toBe(hash);
  });

  it("computeFileSha256 differs for different content", async () => {
    const fileA = path.join(tmpDir, "a.txt");
    const fileB = path.join(tmpDir, "b.txt");
    fs.writeFileSync(fileA, "content A");
    fs.writeFileSync(fileB, "content B");

    const hashA = await computeFileSha256(fileA);
    const hashB = await computeFileSha256(fileB);
    expect(hashA).not.toBe(hashB);
  });

  it("computeFileSha256 rejects on missing file", async () => {
    await expect(computeFileSha256(path.join(tmpDir, "nonexistent.txt"))).rejects.toThrow();
  });
});
