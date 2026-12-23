import { SITE_URL } from "astro:env/server";

/** The one absolute address of a page, with no trailing slash, not even on the home page. */
export function canonicalUrl(path: string): string {
  return new URL(path, SITE_URL).href.replace(/\/$/, "");
}
