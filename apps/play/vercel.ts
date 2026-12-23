import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: null,
  // Vite+ installs with the pnpm that package.json pins. The store sits in the project so that
  // Vercel's build cache keeps the files node_modules links to.
  installCommand:
    "npm install -g vite-plus && vp exec -w -- env pnpm_config_store_dir=.pnpm-store vp install --filter '@wordlex/play...'",
  buildCommand: "vp run --filter @wordlex/play build",
  outputDirectory: "dist/client",
  // Next to the database (ADR 0006).
  regions: ["sin1"],
  // Files in the output directory win. Every other path is a page or `/api/*`.
  rewrites: [{ source: "/(.*)", destination: "/api/index" }],
  headers: [
    {
      source: "/assets/(.*)",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
  ],
};
