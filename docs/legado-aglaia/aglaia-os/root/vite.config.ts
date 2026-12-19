import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  // Tauri espera los assets en el filesystem, no como singlefile blob
  build: {
    target: "es2021",
    minify: !process.env.TAURI_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
  // En desarrollo, Tauri necesita que Vite escuche en todas las interfaces
  server: {
    port: 5173,
    strictPort: true,
  },
  // Prevenir advertencia de env de Vite
  envPrefix: ["VITE_", "TAURI_"],
});
