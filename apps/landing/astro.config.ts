import tailwindcss from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";
import { loadEnv } from "vite";

// `astro:env` is not available in this file. The schema below still checks the value in a build.
const { SITE_URL } = loadEnv(process.env.NODE_ENV ?? "production", import.meta.dirname, "SITE_URL");

export default defineConfig({
  ...(SITE_URL && { site: SITE_URL }),
  trailingSlash: "never",
  server: { port: 3000 },
  env: {
    schema: {
      SITE_URL: envField.string({ context: "server", access: "public", url: true }),
      PLAY_URL: envField.string({ context: "server", access: "public", url: true }),
    },
  },
  vite: { plugins: [tailwindcss()] },
});
