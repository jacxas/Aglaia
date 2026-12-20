/**
 * Handlers reales de escritorio (hardening 2026-12-20):
 *  - realFsListHandler: nueva implementación para la tool 'listDirectory'
 *    (antes anunciada en el registry pero no ejecutable).
 *  - realFsReadHandler / realFsWriteHandler: symlink escape ahora también
 *    bloqueado en escritura y en lectura vía lstat.
 *  - realTerminalExecuteHandler: veto de patrones destructivos y env limpio.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import {
  realFsListHandler,
  realFsReadHandler,
  realFsWriteHandler,
  realTerminalExecuteHandler,
} from "./desktopHandlers";

let workspace: string;

describe("handlers reales de escritorio (sandbox)", () => {
  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), "aglaia-ws-"));
    fs.writeFileSync(path.join(workspace, "nota.txt"), "contenido noble");
    fs.mkdirSync(path.join(workspace, "sub"));
    fs.writeFileSync(path.join(workspace, "sub", "anidado.txt"), "abc");
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  it("listDirectory lista el workspace", async () => {
    const r = await realFsListHandler({ dirPath: "." }, { workspacePath: workspace });
    expect(r.success).toBe(true);
    const names = (r.entries || []).map((e) => e.name).sort();
    expect(names).toEqual(["nota.txt", "sub"]);
    expect(r.count).toBe(2);
  });

  it("listDirectory bloquea traversal fuera del workspace", async () => {
    const r = await realFsListHandler({ dirPath: "../../../etc" }, { workspacePath: workspace });
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/traversal/i);
  });

  it("read lee un archivo del workspace", async () => {
    const r = await realFsReadHandler({ filePath: "nota.txt" }, { workspacePath: workspace });
    expect(r.success).toBe(true);
    expect(r.content).toBe("contenido noble");
  });

  it("read bloquea symlink que escapa del workspace", async () => {
    fs.symlinkSync("/etc/hostname", path.join(workspace, "trampa.lnk"));
    const r = await realFsReadHandler({ filePath: "trampa.lnk" }, { workspacePath: workspace });
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/Symlink|escapes/i);
  });

  it("write crea un archivo dentro del workspace", async () => {
    const r = await realFsWriteHandler(
      { filePath: "sub/nuevo.txt", content: "escrito por el kernel" },
      { workspacePath: workspace }
    );
    expect(r.success).toBe(true);
    expect(fs.readFileSync(path.join(workspace, "sub", "nuevo.txt"), "utf8")).toBe("escrito por el kernel");
  });

  it("write bloquea un symlink preexistente que apunta fuera", async () => {
    const outside = path.join(path.dirname(workspace), "aglaia-fuera.txt");
    fs.writeFileSync(outside, "original");
    fs.symlinkSync(outside, path.join(workspace, "salida.lnk"));
    const r = await realFsWriteHandler(
      { filePath: "salida.lnk", content: "sobrescrito" },
      { workspacePath: workspace }
    );
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/Symlink|escapes/i);
    expect(fs.readFileSync(outside, "utf8")).toBe("original"); // intacto
    fs.unlinkSync(outside);
  });

  it("terminal ejecuta un comando inocuo con cwd en el workspace", async () => {
    const r = await realTerminalExecuteHandler(
      { command: process.platform === "win32" ? "cd" : "pwd" },
      { workspacePath: workspace }
    );
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe(workspace);
  });

  it("terminal veta patrones destructivos (rm -rf)", async () => {
    const r = await realTerminalExecuteHandler(
      { command: "rm -rf /" },
      { workspacePath: workspace }
    );
    expect(r.exitCode).toBe(126);
    expect(r.stderr).toMatch(/Sandbox Veto|rm -rf/i);
  });

  it("terminal NO expone variables de entorno sensibles al proceso hijo", async () => {
    process.env.AGLAIA_TEST_SECRET = "secreto-de-prueba";
    const r = await realTerminalExecuteHandler(
      { command: process.platform === "win32" ? "echo %AGLAIA_TEST_SECRET%" : "echo $AGLAIA_TEST_SECRET" },
      { workspacePath: workspace }
    );
    // La blocklist (…SECRET$) debe haber filtrado la variable del env del hijo.
    expect(r.stdout).not.toContain("secreto-de-prueba");
    delete process.env.AGLAIA_TEST_SECRET;
  });
});
