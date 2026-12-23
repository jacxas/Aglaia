import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
// defineConfig desde vitest/config: mismo contrato que vite + tipos del bloque `test`.
import {defineConfig} from 'vitest/config';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Permitir el host de preview del sandbox (dominios *.e2b.app) además de localhost.
      allowedHosts: ['.e2b.app'],
      host: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    test: {
      // Los 26 archivos de test corren en secuencia: cada worker de vitest es un
      // proceso Node independiente y varios abren la MISMA SQLite (los tests no
      // fijan AGLAIA_DB_DIR). En runners de CI de 2 núcleos la contención
      // cross-proceso produjo SQLITE_BUSY intermitente — "database is locked"
      // (errcode 5) en guard.test.ts, run de CI 51206262269 del 2026-12-23 —
      // incluso con busy_timeout=5000 + WAL (src/db.ts:412-418). Secuencial
      // elimina la contención de raíz; cada archivo sigue aislado (proceso
      // fresco) y el coste es solo segundos de reloj en la suite.
      fileParallelism: false,
    },
  };
});
