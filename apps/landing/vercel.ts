import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "astro",
  // Vite+ installs with the pnpm that package.json pins. The store sits in the project so that
  // Vercel's build cache keeps the files node_modules links to.
  installCommand:
    "npm install -g vite-plus && vp exec -w -- env pnpm_config_store_dir=.pnpm-store vp install --filter '@wordlex/landing...'",
  buildCommand: "vp run --filter @wordlex/landing build",
  outputDirectory: "dist",
  // `/privacy/` redirects to `/privacy`, its canonical address.
  trailingSlash: false,
};
