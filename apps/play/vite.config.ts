import { existsSync } from "node:fs";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite-plus";

export default defineConfig(({ command }) => {
  // Vite keeps `.env` to itself, and Effect `Config` reads `process.env`. The shell still wins.
  const env = join(import.meta.dirname, ".env");
  if (command === "serve" && existsSync(env)) process.loadEnvFile(env);

  return {
    plugins: [
      tailwindcss(),
      htmlServer({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" }),
    ],
    build: { outDir: "dist/client" },
    server: { port: 3001, strictPort: true },
  };
});
