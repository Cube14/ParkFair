import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxy = { "/api": { target: env.PARKFAIR_API_PROXY || "http://127.0.0.1:5000" } };
  return {
    plugins: [
      process.env.PARKFAIR_PILOT_WEB === "1" && {
        name: "parkfair-pilot-media",
        enforce: "pre",
        resolveId(source, importer) {
          if (importer && /\/(?:assets\/(?:backgrounds|illustrations|lottie)|animations)\//.test(source)) {
            return "\0parkfair-pilot-media";
          }
        },
        load(id) {
          if (id === "\0parkfair-pilot-media") return "export default null";
        },
      },
      react(),
      tailwindcss(),
    ],
    server: { proxy, fs: { allow: [
      fileURLToPath(new URL(".", import.meta.url)),
      fileURLToPath(new URL("../mobile/src", import.meta.url)),
    ] } },
    preview: { proxy },
  };
});
