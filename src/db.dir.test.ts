/**
 * Regresión: AGLAIA_DB_DIR apuntando a un directorio inexistente (primer
 * arranque con un volumen nuevo en Docker). server.ts llama ensureDbDir()
 * tras cargar .env; sin ese paso, node:sqlite abría con SQLITE_CANTOPEN —
 * "unable to open database file" — y la primera escritura devolvía 500 con
 * arranque aparentemente limpio (smoke test 2026-12-23).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureDbDir, resolveDbFile } from "./server/ensureDbDir";

describe("db: AGLAIA_DB_DIR inexistente (volumen nuevo)", () => {
  it("ensureDbDir crea el directorio y la base abre en el primer uso", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "aglaia-dbdir-"));
    const nested = path.join(base, "volume", "data"); // aún no existe
    process.env.AGLAIA_DB_DIR = nested;
    expect(fs.existsSync(nested)).toBe(false);

    ensureDbDir();
    expect(fs.existsSync(nested)).toBe(true);

    // Con el directorio ya garantizado, la apertura perezosa de db.ts funciona.
    const { dbService } = await import("./db");
    const messages = await dbService.getMessages();
    expect(Array.isArray(messages)).toBe(true);
    expect(fs.existsSync(resolveDbFile())).toBe(true);
  });
});
