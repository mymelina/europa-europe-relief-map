import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  const isSingleFile = mode === "singlefile";
  return {
    base: "./",
    plugins: [
      react(),
      tailwindcss(),
      ...(isSingleFile ? [viteSingleFile()] : []),
    ],
    // Large geology/history JSON must stay a string (JSON.parse) at build time
    json: { stringify: true },
    build: isSingleFile
      ? { assetsInlineLimit: () => true, chunkSizeWarningLimit: 100000 }
      : { sourcemap: false, chunkSizeWarningLimit: 60000 },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
  };
});
