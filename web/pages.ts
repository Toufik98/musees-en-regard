/** Pages complètes, écrites au build : le premier face-à-face se lit sans JavaScript. */
import type { Compare, Lang, Meta } from "./src/data.ts";
import { longest } from "./src/data.ts";
import { count, evolution, longDate, pairNotes, sentence, TEXT } from "./src/text.ts";
import { method } from "./src/method.ts";
import * as view from "./src/view.ts";

export const BASE = "/projects/musees-en-regard/";
const SITE = "https://tferhat.com";
const PATHS = { home: { fr: "", en: "en/" }, method: { fr: "methode/", en: "en/method/" }, missing: { fr: "", en: "en/" } } as const;
export interface Source { pair: Compare; meta: Meta }
export const YEAR = 2024;

function shell(source: Source, lang: Lang, page: keyof typeof PATHS, title: string, description: string, body: string, head = ""): string {
  const fr = lang === "fr", other = fr ? "en" : "fr", t = TEXT[lang];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#7a1f2b">
${page === "missing" ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${BASE}${PATHS[page][lang]}">
<link rel="alternate" hreflang="fr" href="${SITE}${BASE}${PATHS[page].fr}">
<link rel="alternate" hreflang="en" href="${SITE}${BASE}${PATHS[page].en}">`}
<link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${BASE}fonts/work-sans-6.0.2.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${BASE}fonts/bodoni-moda-6.0.1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}style.css">
${head}</head>
<body>
<a class="skip" href="#contenu">${fr ? "Aller au contenu" : "Skip to content"}</a>
<header class="top">${page === "home" ? `<h1>${t.title}</h1><p>${t.subtitle}</p>` : `<p class="home"><a href="${BASE}${PATHS.home[lang]}">${t.title}</a></p>`}<a id="langue" class="lang" href="${BASE}${PATHS[page][other]}" lang="${other}" hreflang="${other}">${fr ? "English" : "Français"}</a></header>
<main id="contenu">
${body}
</main>
<footer class="foot">
<p><strong>${t.noEffect}</strong> ${t.unit}</p>
<p id="credit">${t.credit(longDate(source.meta.files.attendance.published_at, lang))} ${page !== "method" ? `<a href="${BASE}${PATHS.method[lang]}">${fr ? "Méthode et limites" : "Method and limits"}</a>` : ""}</p>
</footer>
</body>
</html>
`;
}

export function home(source: Source, lang: Lang): string {
  const { pair } = source;
  const fr = lang === "fr", t = TEXT[lang];
  const foot = (side: "a" | "b") => `<div class="${side}"><div id="lecture-${side}" class="reading">${view.reading(pair[side], YEAR, lang)}</div><button type="button" class="link" data-change="${side}">${fr ? "Changer de musée" : "Change museum"}</button></div>`;
  const body = `<p id="phrase" class="claim">${view.escape(sentence(pair, YEAR, lang))}</p>
<p id="etat" class="status" role="status"></p><button type="button" id="reessayer" class="button quiet" hidden>${t.retry}</button>
<section class="duel" aria-label="${fr ? "Face-à-face" : "Face to face"}">
<svg class="defs" aria-hidden="true"><defs>${(["a", "b"] as const).map((side) => `<pattern id="hachures-${side}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(${side === "a" ? 45 : -45})"><rect class="line-${side}" width="2.2" height="6"/></pattern>`).join("")}</defs></svg>
<div class="cartels"><div id="cartel-a" class="a">${view.cartel(pair.a, YEAR, lang)}</div><div id="cartel-b" class="b">${view.cartel(pair.b, YEAR, lang)}</div></div>
<div id="annees" class="rows" role="radiogroup" aria-label="${fr ? "Année" : "Year"}">${view.rows(pair, YEAR, lang)}</div>
<div class="readings">${foot("a")}${foot("b")}</div>
</section>
<div class="under">
<p class="legend"><span><i class="key free"></i>${t.free}</span><span><i class="key paid"></i>${t.paid}</span><span><i class="key void"></i>${t.empty}</span></p>
<p id="couverture"><strong>${t.coverage(pair.coverage.shared, pair.coverage.total)}.</strong> ${view.escape(evolution(pair, lang))}</p>
<p id="echelle">${t.scale(count(longest(pair), lang))} ${t.disrupted}</p>
<ul id="reserves" class="remarks">${pairNotes(pair, lang).map((n) => `<li>${view.escape(n)}</li>`).join("")}</ul>
<details class="values"><summary>${t.allValues}</summary><div class="scroll" tabindex="0" role="region" aria-label="${t.allValues}"><table id="valeurs">${view.table(pair, lang)}</table></div></details>
<div class="actions"><button type="button" id="faire" class="button">${fr ? "Faire l'affiche" : "Make the poster"}</button><button type="button" id="copier" class="button quiet">${fr ? "Copier le lien" : "Copy link"}</button><a id="csv" class="button quiet" href="${BASE}api/v1/compare.csv?a=${pair.a.ref}&amp;b=${pair.b.ref}" download>${fr ? "Télécharger le CSV" : "Download CSV"}</a></div>
<p id="lien-etat" class="status" role="status"></p><input id="lien" class="copy" readonly hidden aria-label="${fr ? "Lien à copier" : "Link to copy"}">
</div>
<dialog id="mur" class="wall" aria-labelledby="mur-titre">
<div class="wall-top"><h2 id="mur-titre" tabindex="-1" autofocus></h2><button type="button" id="mur-fermer" class="button quiet">${fr ? "Revenir" : "Back"}</button><p id="mur-face"></p></div>
<form id="mur-filtres" class="filters" role="search"><label>${fr ? "Nom ou ville" : "Name or town"}<input id="mur-nom" type="search" autocomplete="off" maxlength="80"></label><label>${fr ? "Région" : "Region"}<select id="mur-region"><option value="">${fr ? "Toutes" : "All"}</option></select></label><label>${fr ? "Domaine" : "Domain"}<select id="mur-domaine"><option value="">${fr ? "Tous" : "All"}</option></select></label><label class="check"><input id="mur-complets" type="checkbox">${fr ? "Renseignés toutes les années" : "Data for every year"}</label></form>
<div class="wall-status"><p id="mur-etat" class="status" role="status"></p><button type="button" id="mur-reessayer" class="button quiet" hidden>${t.retry}</button></div>
<section id="comparables-bloc" aria-labelledby="comparables-titre"><h3 id="comparables-titre"></h3><p id="comparables-regle"></p><ul id="comparables" class="tickets"></ul></section>
<section aria-labelledby="cadres-titre"><h3 id="cadres-titre">${t.allFrames}</h3><p>${t.framesRule}</p><div id="cadres" class="frames" role="group" aria-labelledby="cadres-titre"></div><button type="button" id="mur-suite" class="button quiet" hidden></button></section>
</dialog>
<dialog id="affiche" aria-labelledby="affiche-titre">
<div class="sheet"><img id="affiche-image" alt=""></div>
<div class="desk"><h2 id="affiche-titre">${fr ? "Votre affiche" : "Your poster"}</h2>
<p>${fr ? "Dessinée sur votre appareil. Rien n'est envoyé." : "Drawn on your device. Nothing is sent."}</p>
<p id="affiche-etat" class="status" role="status"></p>
<div class="actions"><button type="button" id="png" class="button">${fr ? "Image PNG" : "PNG image"}</button><a id="svg" class="button quiet" download>${fr ? "Fichier SVG" : "SVG file"}</a><button type="button" id="imprimer" class="button quiet">${fr ? "Imprimer" : "Print"}</button><button type="button" id="fermer" class="button quiet">${fr ? "Fermer" : "Close"}</button></div>
<details><summary>${fr ? "Le texte de l'affiche" : "The poster as text"}</summary><div id="affiche-texte"></div></details></div>
</dialog>
<script type="application/json" id="premier">${JSON.stringify(pair).replace(/</g, "\\u003c")}</script>`;
  return shell(source, lang, "home", t.title, fr
    ? "Choisissez deux Musées de France : leurs entrées et leur part gratuite, année après année, sur une affiche à imprimer."
    : "Choose two Musées de France: their admissions and free share, year by year, on a poster to print.", body,
  `<script type="module" src="${BASE}app/app.js"></script>\n${["data", "text", "view", "link", "api"].map((m) => `<link rel="modulepreload" href="${BASE}app/${m}.js">\n`).join("")}`);
}

export function methodPage(source: Source, lang: Lang): string {
  const fr = lang === "fr", title = fr ? "Méthode et limites" : "Method and limits";
  return shell(source, lang, "method", `${title} | ${TEXT[lang].title}`, fr
    ? "Ce que comptent les entrées déclarées des Musées de France, les règles de calcul, les regroupements et les limites."
    : "What the reported admissions of Musées de France count, how they are calculated, groupings and limits.",
  `<article class="text"><h1>${title}</h1><p id="etat" class="status" role="status"></p><div id="methode">${method(source.meta, lang)}</div></article>`,
  `<script type="module" src="${BASE}app/refresh.js"></script>\n`);
}
/** Une seule page pour les deux langues : le serveur ne sait pas laquelle était demandée. */
export const missing = (source: Source): string => shell(source, "fr", "missing", `Page introuvable | ${TEXT.fr.title}`, "Page introuvable.",
  `<article class="text"><h1>Cette page n'existe pas</h1><p><a href="${BASE}">Revenir au face-à-face</a></p><p lang="en">This page does not exist. <a href="${BASE}en/">Back to the comparison</a></p></article>`);
