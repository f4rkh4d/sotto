/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// The ESM build of libsodium-wrappers uses a relative `./libsodium.mjs` import
// that breaks under npm-workspace hoisting. The CJS/UMD build (package `main`)
// resolves the `libsodium` core as a bare dependency, which is hoist-safe.
// createRequire resolves with the `require` condition, yielding the CJS main.
const sodiumCjs = require.resolve("libsodium-wrappers-sumo");

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "libsodium-wrappers-sumo": sodiumCjs } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          // Split heavy vendors so they cache independently of app code and
          // load in parallel with the main chunk.
          react: ["react", "react-dom"],
          crypto: ["libsodium-wrappers-sumo"]
        }
      }
    }
  },
  server: {
    proxy: {
      "/api": "http://localhost:3300",
      "/ws": { target: "ws://localhost:3300", ws: true }
    }
  },
  // Unit tests (crypto, backoff) are pure logic and need no DOM. node avoids a
  // jsdom/Node realm mismatch on Uint8Array inside libsodium.
  test: { environment: "node" }
});
