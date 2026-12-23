/**
 * Garantiza que el directorio de la base SQLite exista antes del primer uso.
 *
 * db.ts abre la conexión de forma perezosa (getSqliteDb en la primera query).
 * Con AGLAIA_DB_DIR apuntando a un directorio inexistente (p. ej. un volumen
 * nuevo en Docker), node:sqlite abría con SQLITE_CANTOPEN — "unable to open
 * database file" —: el arranque se veía limpio pero la primera escritura
 * devolvía 500 crípticos. server.ts llama a ensureDbDir() justo después de
 * cargar .env, antes de servir cualquier ruta.
 */
import fs from "node:fs";
import path from "node:path";

/** Réplica de la resolución de db.ts: AGLAIA_DB_DIR o cwd + aglaia_data.db. */
export function resolveDbFile(): string {
  const dir = process.env.AGLAIA_DB_DIR?.trim()
    ? path.resolve(process.env.AGLAIA_DB_DIR.trim())
    : process.cwd();
  return path.join(dir, "aglaia_data.db");
}

/** Crea recursivamente el directorio que contiene la base (idempotente). */
export function ensureDbDir(): void {
  fs.mkdirSync(path.dirname(resolveDbFile()), { recursive: true });
}
