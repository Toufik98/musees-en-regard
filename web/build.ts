/** Écrit les pages dans dist/, à côté des modules compilés par tsc. */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { home, methodPage, missing, sitemap, type Source } from "./pages.ts";

const dist = join(import.meta.dirname, "dist");
/** Réponses exactes de l'API, gardées pour écrire le premier face-à-face. */
const read = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, "reference", `${name}.json`), "utf8"));
const source: Source = { pair: read("compare"), meta: read("meta") };
cpSync(join(import.meta.dirname, "public"), dist, { recursive: true });
const write = (path: string, html: string) => {
  mkdirSync(dirname(join(dist, path)), { recursive: true });
  writeFileSync(join(dist, path), html);
};
write("index.html", home(source, "fr"));
write("en/index.html", home(source, "en"));
write("methode/index.html", methodPage(source, "fr"));
write("en/method/index.html", methodPage(source, "en"));
write("404.html", missing(source));
write("sitemap.xml", sitemap());
