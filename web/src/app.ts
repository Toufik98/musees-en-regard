import { API, get, Refused, ROOT } from "./api.ts";
import type { Compare, Lang, Meta, Side } from "./data.ts";
import { longest } from "./data.ts";
import { decode, withYear } from "./link.ts";
import type { Measure } from "./poster.ts";
import { count, evolution, longDate, pairNotes, sentence, TEXT } from "./text.ts";
import * as view from "./view.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lang = document.documentElement.lang as Lang;
const t = TEXT[lang];
let pair = JSON.parse($("premier").textContent!) as Compare;
let year = pair.shared_years.at(-1)!;
let meta: Meta | null = null;
let notice = "";
let retry: (() => void) | null = null;

function render(): void {
  $("phrase").innerHTML = view.tied(sentence(pair, year, lang));
  $("etat").innerHTML = [meta?.stale ? t.stale(longDate(meta.checked_at, lang)) : "", meta?.sample ? t.sample : "", notice].filter(Boolean).join(" ");
  for (const side of ["a", "b"] as Side[]) {
    $(`cartel-${side}`).innerHTML = view.cartel(pair[side], year, lang);
    $(`lecture-${side}`).innerHTML = view.reading(pair[side], year, lang);
  }
  $("couverture").innerHTML = `<strong>${t.coverage(pair.coverage.shared, pair.coverage.total)}.</strong> ${view.tied(evolution(pair, lang))}`;
  $("echelle").textContent = `${t.scale(count(longest(pair), lang))} ${t.disrupted}`;
  $("reserves").innerHTML = view.remarks(pairNotes(pair, lang));
  $("reessayer").hidden = !retry;
  $("valeurs").innerHTML = view.table(pair, lang);
  $<HTMLButtonElement>("faire").disabled = !pair.shared_years.length;
  $<HTMLAnchorElement>("csv").href = new URL(`compare.csv?a=${pair.a.ref}&b=${pair.b.ref}`, API).href;
  const query = withYear(pair.poster.link, year);
  history.replaceState(null, "", location.pathname + query);
  $<HTMLAnchorElement>("langue").search = query;
}
/** Les lignes ne sont réécrites que pour une autre paire : le bouton radio garde ainsi le focus. */
function show(next: Compare, wanted: number | null): void {
  pair = next;
  const known = pair.a.years.map((y) => y.year);
  year = wanted !== null && known.includes(wanted) ? wanted : pair.shared_years.at(-1) ?? known.at(-1)!;
  $("annees").innerHTML = view.rows(pair, year, lang);
  render();
}
$("annees").addEventListener("change", (event) => {
  year = Number((event.target as HTMLInputElement).value);
  render();
});

// ------------------------------------------------------------------ affiche
let drawn: { svg: Blob; name: string } | null = null;
const dataUrl = async (path: string) => {
  const blob = await (await fetch(new URL(path, ROOT))).blob();
  return await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(new Blob([blob], { type: "font/woff2" }));
  });
};
let embedded: Promise<{ name: string; text: string }> | null = null;

$("faire").addEventListener("click", async () => {
  const dialog = $<HTMLDialogElement>("affiche");
  $("affiche-etat").textContent = t.loading;
  dialog.showModal();
  document.body.classList.add("printing");
  try {
    const { OPTICAL, poster, posterText } = await import("./poster.ts");
    embedded ??= Promise.all(["fonts/bodoni-moda-6.0.1.woff2", "fonts/work-sans-6.0.2.woff2"].map(dataUrl)).then(([name, text]) => ({ name: name!, text: text! }));
    embedded.catch(() => { embedded = null; });
    const [fonts] = await Promise.all([embedded, document.fonts.load('600 40px "Bodoni Moda"'), document.fonts.load('400 20px "Work Sans"')]);
    // Mesuré par le navigateur dans un vrai texte SVG : le canevas ignore l'axe optique de la police.
    const ruler = document.createElementNS("http://www.w3.org/2000/svg", "text");
    document.querySelector(".defs")!.append(ruler);
    const measure: Measure = (text, font, size, weight) => {
      ruler.style.cssText = `font:${weight} ${size}px ${font === "name" ? `"Bodoni Moda",Georgia,serif;font-variation-settings:"opsz" ${OPTICAL}` : '"Work Sans",Arial,sans-serif;font-variant-numeric:lining-nums tabular-nums'}`;
      ruler.textContent = text;
      return ruler.getComputedTextLength();
    };
    const canonical = document.querySelector<HTMLLinkElement>("link[rel=canonical]")!.href;
    const options = { lang, sample: meta?.sample ?? false, address: canonical + pair.poster.link, measure, fonts };
    const svg = new Blob([poster(pair, options)], { type: "image/svg+xml" });
    ruler.remove();
    const image = $<HTMLImageElement>("affiche-image");
    URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(svg);
    const words = posterText(pair, options);
    image.alt = words.slice(0, 1).concat(words[1]!, words[2]!).join(" ");
    $("affiche-texte").innerHTML = words.map((line) => `<p>${view.escape(line)}</p>`).join("");
    drawn = { svg, name: `${lang === "fr" ? "musees-en-regard" : "museums-face-to-face"}-${pair.a.ref}-${pair.b.ref}` };
    const save = $<HTMLAnchorElement>("svg");
    save.href = image.src;
    save.download = `${drawn.name}.svg`;
    await image.decode();
    $("affiche-etat").textContent = "";
  } catch {
    $("affiche-etat").textContent = t.posterFailed;
  }
});
/** 2 480 sur 3 507 pixels : une page A4 à 300 points par pouce. */
$("png").addEventListener("click", async () => {
  if (!drawn) return;
  try {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [2480, 3507];
    canvas.getContext("2d")!.drawImage($<HTMLImageElement>("affiche-image"), 0, 0, 2480, 3507);
    const png = await new Promise<Blob>((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("png"))), "image/png"));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(png);
    link.download = `${drawn.name}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  } catch {
    $("affiche-etat").textContent = t.posterFailed;
  }
});
$("imprimer").addEventListener("click", () => print());
$("fermer").addEventListener("click", () => $<HTMLDialogElement>("affiche").close());
$("affiche").addEventListener("close", () => { document.body.classList.remove("printing"); $("faire").focus(); });

$("copier").addEventListener("click", async () => {
  const url = location.origin + location.pathname + withYear(pair.poster.link, year);
  const field = $<HTMLInputElement>("lien");
  try {
    await navigator.clipboard.writeText(url);
    $("lien-etat").textContent = t.copied;
    field.hidden = true;
  } catch {
    $("lien-etat").textContent = t.copyByHand;
    field.hidden = false;
    field.value = url;
    field.select();
  }
});

// ------------------------------------------------------------------ mur
document.querySelector(".duel")!.addEventListener("click", async (event) => {
  const side = (event.target as Element).closest<HTMLElement>("[data-change]")?.dataset.change as Side | undefined;
  if (!side) return;
  const { openWall } = await import("./wall.ts");
  const facing = side === "a" ? "b" : "a";
  openWall({ side, here: pair[side], facing: pair[facing], lang, meta, hang: async (ref) => {
    const next = await get<Compare>(side === "a" ? `compare?a=${ref}&b=${pair.b.ref}` : `compare?a=${pair.a.ref}&b=${ref}`);
    [notice, retry] = ["", null];
    // Le retour du navigateur rend la paire précédente.
    history.pushState(null, "", location.href);
    show(next, year);
    $("lien-etat").textContent = "";
    $("lien").hidden = true;
  } });
});

// ------------------------------------------------------------------ départ
const FIRST = { a: pair.a.ref, b: pair.b.ref };
/** Un musée absent du fichier : l'autre reste, avec un comparable en face, ou à défaut un musée de départ. */
async function replace(a: string, b: string, unknown: string[]): Promise<Compare> {
  const lost = { a: unknown.includes(a), b: unknown.includes(b) };
  if (lost.a === lost.b) {
    notice = t.goneBoth;
    return await get<Compare>(`compare?a=${FIRST.a}&b=${FIRST.b}`);
  }
  const kept = lost.a ? b : a;
  const found = await get<view.Similar>(`museums/${kept}/similar?limit=1`);
  const other = found.museums[0]?.ref ?? (kept === FIRST.a ? FIRST.b : FIRST.a);
  notice = t.goneReplaced(lost.a ? a : b);
  return await get<Compare>(lost.a ? `compare?a=${other}&b=${kept}` : `compare?a=${kept}&b=${other}`);
}
async function load(): Promise<void> {
  const link = decode(location.search);
  const wanted = link && link !== "broken" && link.a !== link.b ? link : null;
  [notice, retry] = [link && !wanted ? t.broken : "", null];
  const { a, b } = wanted ?? FIRST;
  document.querySelector(".duel")!.setAttribute("aria-busy", "true");
  try {
    const [found, next] = await Promise.all([meta ?? get<Meta>("meta"), get<Compare>(`compare?a=${a}&b=${b}`).catch((error) => {
      if (error instanceof Refused && error.detail.code === "unknown_museum") return replace(a, b, error.detail.unknown ?? []);
      throw error;
    })]);
    meta = found;
    if (wanted?.revision && !notice && wanted.revision !== next.revision) notice = t.revised;
    show(next, wanted?.year ?? null);
  } catch (error) {
    console.error(error);
    // L'adresse demandée reste dans la barre : Réessayer repart d'elle.
    notice = t.error;
    retry = () => void load();
    $("etat").textContent = notice;
    $("reessayer").hidden = false;
  }
  document.querySelector(".duel")!.removeAttribute("aria-busy");
}
$("reessayer").addEventListener("click", () => retry?.());
addEventListener("popstate", () => {
  const link = decode(location.search);
  if (!link || link === "broken" || link.a !== pair.a.ref || link.b !== pair.b.ref) void load();
});
void load();
