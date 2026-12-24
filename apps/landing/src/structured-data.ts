import { canonicalUrl } from "./canonical.ts";
import { type GamePage, homePath } from "./pages.ts";

/** What a search engine reads about a game page, as JSON-LD that is safe inside a `<script>`. */
export function structuredData(page: GamePage): string {
  const url = canonicalUrl(page.path);
  const home = homePath(page.locale);

  const graph: object[] = [
    {
      "@type": "VideoGame",
      name: "WordleX",
      url,
      description: page.description,
      image: canonicalUrl("/opengraph-image.png"),
      inLanguage: page.locale,
      genre: "Word game",
      playMode: "https://schema.org/SinglePlayer",
      gamePlatform: "Web browser",
      offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    },
  ];
  if (page.path === "/") {
    graph.push({
      "@type": "WebSite",
      name: "WordleX",
      alternateName: "wordlex.afiefabd.com",
      url,
    });
  }
  if (page.path !== home) {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "WordleX", item: canonicalUrl(home) },
        { "@type": "ListItem", position: 2, name: page.link, item: url },
      ],
    });
  }

  // A `<` in the text could otherwise close the script.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll(
    "<",
    String.raw`\u003c`,
  );
}
