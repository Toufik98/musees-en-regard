/** Écrit public/apercu-fr.png et apercu-en.png, les images des liens partagés : le vrai face-à-face, en grand.
 * À relancer si le dessin ou l'exemple change : npm run apercu (Chromium de Playwright). */
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { YEAR } from "./pages.ts";
import { SIZE } from "./share.ts";
import type { Compare } from "./src/data.ts";
import { TEXT } from "./src/text.ts";
import * as view from "./src/view.ts";

const file = (path: string) => new URL(path, import.meta.url);
const pair: Compare = JSON.parse(readFileSync(file("reference/compare.json"), "utf8"));
// Six années tiennent en grand : de 2019 à 2024.
for (const side of ["a", "b"] as const) pair[side].years = pair[side].years.slice(-6);
const browser = await chromium.launch();
for (const lang of ["fr", "en"] as const) {
  const t = TEXT[lang];
  const page = await browser.newPage({ viewport: SIZE });
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    return path === "/" ? route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="${lang}"><link rel="stylesheet" href="/style.css"><style>
html { zoom: 2; }
body { height: 315px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; }
.top { width: 100%; justify-content: space-between; min-height: 0; padding-top: 14px; }
.duel { width: 100%; margin: 0 auto 14px; padding-inline: var(--edge); }
.legend { font-size: 13px; }
.domains { display: none !important; }
</style><body><header class="top"><h1>${t.title}</h1><p class="legend" style="display:flex"><span><i class="key free"></i>${t.free}</span><span><i class="key paid"></i>${t.paid}</span></p></header>
<section class="duel"><svg class="defs"><defs>${(["a", "b"] as const).map((side) => `<pattern id="hachures-${side}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(${side === "a" ? 45 : -45})"><rect class="line-${side}" width="2.2" height="6"/></pattern>`).join("")}</defs></svg>
<div class="cartels"><div class="a">${view.cartel(pair.a, YEAR, lang)}</div><div class="b">${view.cartel(pair.b, YEAR, lang)}</div></div>
<div class="rows">${view.rows(pair, YEAR, lang)}</div></section>` })
      // Le site n'attend pas ses polices ; l'image, si.
      : path.endsWith(".css") ? route.fulfill({ contentType: "text/css", body: readFileSync(file(`public${path}`), "utf8").replaceAll("font-display: optional", "font-display: block") })
      : route.fulfill({ contentType: "font/woff2", body: readFileSync(file(`public${path}`)) });
  });
  await page.goto("http://apercu.localhost/");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file(`public/apercu-${lang}.png`).pathname });
}
await browser.close();
