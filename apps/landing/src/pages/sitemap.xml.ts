import type { APIRoute } from "astro";
import { canonicalUrl } from "../canonical.ts";
import { PRIVACY_UPDATED, TERMS_UPDATED } from "../legal.ts";
import { GAME_PAGES } from "../pages.ts";

/** Only this host's pages: a sitemap may not speak for the play app's host. */
const PAGES = [
  ...GAME_PAGES.map(({ path }) => ({ path, updated: undefined })),
  { path: "/privacy", updated: PRIVACY_UPDATED },
  { path: "/tos", updated: TERMS_UPDATED },
];

export const GET: APIRoute = () => {
  const urls = PAGES.map(({ path, updated }) => {
    const lastmod = updated ? `\n<lastmod>${updated}</lastmod>` : "";
    return `<url>\n<loc>${canonicalUrl(path)}</loc>${lastmod}\n</url>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
