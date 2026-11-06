import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // the web app compiles the shared package from source: edits show up instantly through hot
      // reload, and there is no built copy that can go stale
      "@pos/shared": fileURLToPath(new URL("../../packages/shared/src/index.ts", import.meta.url)),
    },
  },
  server: {
    port: 3100,
    strictPort: true,
    // same origin as production (Caddy serves /api from the API), so cookies stay SameSite=Strict
    // ws: the live van tracking socket (/api/vans/socket) goes through the same proxy
    proxy: { "/api": { target: "http://127.0.0.1:3101", changeOrigin: false, ws: true } },
  },
  // pre-bundled up front: a dependency found mid-session leaves open pages blank until Vite re-optimises
  optimizeDeps: { include: ["react-dom"] },
  build: { sourcemap: false, target: "es2022" },
});
