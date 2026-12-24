import { readFile } from "node:fs/promises";
import type { APIRoute, GetStaticPaths } from "astro";

/** Browsers and crawlers ask for these by name at the root, so they cannot be hashed assets. */
export const getStaticPaths = (() => [
  { params: { icon: "favicon.ico" }, props: { asset: "favicon.ico" } },
  { params: { icon: "icon.svg" }, props: { asset: "icon.svg" } },
  { params: { icon: "apple-icon.png" }, props: { asset: "apple-touch-icon.png" } },
]) satisfies GetStaticPaths;

export const GET: APIRoute<{ asset: string }> = async ({ props }) =>
  new Response(await readFile(new URL(import.meta.resolve(`@wordlex/ui/assets/${props.asset}`))));
