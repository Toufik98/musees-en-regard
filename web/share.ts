/** Aperçu des liens, données structurées et plan de site. Le même fichier dans les quatre applications de données. */
type Lang = "fr" | "en";
type Both = Record<Lang, string>;
export interface App {
  /** Adresse publique, avec la barre finale. Les chemins des pages s'y ajoutent. */
  root: string;
  home: Both;
  name: Both;
  /** Description de la page d'accueil. */
  summary: Both;
  category: string;
  /** Ce que montre l'image public/apercu-<langue>.png, écrite par apercu.ts. */
  picture: Both;
  data: Data[];
}
/** Des données reprises, avec les mots et l'adresse de la page de méthode. */
interface Data { name: Both; description: Both; url: string; by: Partial<Record<"producer" | "provider" | "publisher", Both>>; license: Both; licenseUrl?: string }
export const SIZE = { width: 1200, height: 630 };
const LANGS = ["fr", "en"] as const;
const LOCALES: Both = { fr: "fr_FR", en: "en_GB" };
const AUTHOR = {
  "@type": "Person", "@id": "https://tferhat.com/me/#toufik-ferhat", name: "Toufik Ferhat",
  url: "https://tferhat.com/me/", sameAs: "https://github.com/Toufik98",
};
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const alternates = (app: App, paths: Both, tag: string, end: string) =>
  LANGS.map((lang) => `<${tag} rel="alternate" hreflang="${lang}" href="${app.root}${paths[lang]}"${end}>`).join("\n");

function structured({ root, home, name, summary, category, data }: App, lang: Lang): string {
  const found = {
    "@context": "https://schema.org", "@type": "WebApplication",
    name: name[lang], description: summary[lang], url: root + home[lang], inLanguage: lang,
    applicationCategory: category, operatingSystem: "Web",
    isAccessibleForFree: true, offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
    image: `${root}apercu-${lang}.png`, author: AUTHOR,
    isBasedOn: data.map((source) => ({
      "@type": "Dataset", name: source.name[lang], description: source.description[lang], url: source.url,
      ...Object.fromEntries(Object.entries(source.by).map(([role, who]) => [role, { "@type": "Organization", name: who[lang] }])),
      license: { "@type": "CreativeWork", name: source.license[lang], url: source.licenseUrl },
    })),
  };
  return JSON.stringify(found).replace(/</g, "\\u003c");
}

/** À écrire dans l'en-tête de chaque page qui a une adresse. */
export function share(app: App, lang: Lang, paths: Both, title: string, description: string): string {
  const other = lang === "fr" ? "en" : "fr";
  const og = {
    type: "website", title, description, url: app.root + paths[lang], locale: LOCALES[lang], "locale:alternate": LOCALES[other],
    image: `${app.root}apercu-${lang}.png`, "image:width": SIZE.width, "image:height": SIZE.height, "image:alt": app.picture[lang],
  };
  return `<link rel="canonical" href="${og.url}">
${alternates(app, paths, "link", "")}
${Object.entries(og).map(([key, value]) => `<meta property="og:${key}" content="${escape(String(value))}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${structured(app, lang)}</script>`;
}

/** Une entrée par page et par langue, chacune avec ses deux langues. */
export const sitemap = (app: App, pages: Both[]): string => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages.flatMap((paths) => LANGS.map((lang) => `<url><loc>${app.root}${paths[lang]}</loc>\n${alternates(app, paths, "xhtml:link", "/")}</url>`)).join("\n")}
</urlset>
`;
