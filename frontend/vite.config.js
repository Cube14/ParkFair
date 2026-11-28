import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxy = { "/api": { target: env.PARKFAIR_API_PROXY || "http://127.0.0.1:5000" } };
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy, fs: { allow: [
      fileURLToPath(new URL(".", import.meta.url)),
      fileURLToPath(new URL("../mobile/src", import.meta.url)),
    ] } },
    preview: { proxy },
  };
});
