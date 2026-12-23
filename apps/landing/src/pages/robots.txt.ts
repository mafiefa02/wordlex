import type { APIRoute } from "astro";
import { canonicalUrl } from "../canonical.ts";

/** Search should find this site. The play app is the one that asks crawlers to stay away. */
export const GET: APIRoute = () =>
  new Response(`User-Agent: *\nAllow: /\n\nSitemap: ${canonicalUrl("/sitemap.xml")}\n`);
