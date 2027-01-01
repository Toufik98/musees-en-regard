import { API, get, Refused, ROOT } from "./api.ts";
import type { Compare, Lang, Meta, Museum, Side } from "./data.ts";
import { decode, withYear } from "./link.ts";
import type { Measure } from "./poster.ts";
import { longDate, TEXT } from "./text.ts";
import * as view from "./view.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lang = document.documentElement.lang as Lang;
const t = TEXT[lang];
let pair = JSON.parse($("premier").textContent!) as Compare;
let year = pair.shared_years.at(-1)!;
let meta: Meta | null = null;
let notice = "";
let retry: (() => void) | null = null;

let picked = false;

/** Tout est calculé avant la première écriture : si un texte échoue, la page garde l'état d'avant, complet, avec son lien et son CSV. */
function show(next: Compare, wanted: number | null, said = notice, again = retry, push = false): void {
  const known = next.a.years.map((y) => y.year);
  const chosen = wanted !== null && known.includes(wanted) ? wanted : next.shared_years.at(-1) ?? known.at(-1)!;
  const html = view.page(next, chosen, lang);
  if (next !== pair) html.annees = view.rows(next, chosen, lang);
  html.etat = view.escape([meta?.stale ? t.stale(longDate(meta.checked_at, lang)) : "", meta?.sample ? t.sample : "", said].filter(Boolean).join(" "));
  const csv = new URL(`compare.csv?a=${next.a.ref}&b=${next.b.ref}`, API).href;
  const query = withYear(next.poster.link, chosen);

  // Un visiteur au clavier est peut-être sur une année : ses boutons vont être remplacés, il doit y rester.
  const inside = $("annees").contains(document.activeElement);
  for (const [id, content] of Object.entries(html)) $(id).innerHTML = content;
  if (html.annees && inside) radio(chosen).focus();
  [pair, year, notice, retry] = [next, chosen, said, again];
  $("reessayer").hidden = !retry;
  $<HTMLButtonElement>("faire").disabled = !pair.shared_years.length;
  $<HTMLAnchorElement>("csv").href = csv;
  $<HTMLAnchorElement>("langue").search = query;
  try {
    // Le retour du navigateur rend la paire précédente.
    if (push) history.pushState(null, "", location.pathname + query);
    else history.replaceState(null, "", location.pathname + query);
  } catch { /* Safari refuse plus de 100 adresses en 30 secondes : la suivante sera juste. */ }
}
const radio = (y: number) => document.querySelector<HTMLInputElement>(`#annees [value="${y}"]`)!;
$("annees").addEventListener("change", (event) => {
  picked = true;
  try {
    show(pair, Number((event.target as HTMLInputElement).value));
  } catch (error) {
    console.error(error);
    radio(year).checked = true;
  }
});

/** Une paire, avec le nom des musées que l'API ne cite que par leur référence. */
async function compare(a: string, b: string): Promise<Compare> {
  const next = await get<Compare>(`compare?a=${a}&b=${b}`);
  const here = [next.a, next.b];
  const cited = new Set(here.flatMap((m) => m.years.flatMap((y) => y.identical_total_with)).filter((ref) => !here.some((m) => m.ref === ref)));
  const others = await Promise.all([...cited].map((ref) => get<Museum>(`museums/${ref}`).catch(() => null)));
  next.others = [...here, ...others.filter((m) => m !== null)];
  return next;
}

// ------------------------------------------------------------------ affiche
let drawn: { svg: Blob; name: string } | null = null;
/** La police de l'affiche a son propre nom : celle de la page a pu arriver trop tard pour servir. */
const letters = async (path: string, face: string, weight: string) => {
  const blob = await (await fetch(new URL(path, ROOT))).blob();
  document.fonts.add(await new FontFace(face, await blob.arrayBuffer(), { weight }).load());
  return await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(new Blob([blob], { type: "font/woff2" }));
  });
};
let embedded: Promise<{ name: string; text: string }> | null = null;

/** Sans affiche, rien à enregistrer ni à imprimer : il reste « Réessayer » et « Fermer ». */
function offer(ready: boolean): void {
  for (const id of ["affiche-feuille", "png", "svg", "imprimer"]) $(id).hidden = !ready;
  $("affiche-texte").parentElement!.hidden = !ready;
  $("affiche-reessayer").hidden = ready;
  document.body.classList.toggle("printing", ready);
}
$("faire").addEventListener("click", () => {
  // À la fermeture, le navigateur rend le focus à ce bouton.
  $("faire").focus();
  $<HTMLDialogElement>("affiche").showModal();
  void draw();
});
$("affiche-reessayer").addEventListener("click", () => { $("fermer").focus(); void draw(); });
async function draw(): Promise<void> {
  $("affiche-etat").textContent = t.loading;
  offer(true);
  drawn = null;
  try {
    const { OPTICAL, poster, posterText } = await import("./poster.ts");
    embedded ??= Promise.all([letters("fonts/bodoni-moda-6.0.1.woff2", "Affiche noms", "400 900"), letters("fonts/work-sans-6.0.2.woff2", "Affiche texte", "100 900")]).then(([name, text]) => ({ name: name!, text: text! }));
    embedded.catch(() => { embedded = null; });
    const fonts = await embedded;
    // Mesuré par le navigateur dans un vrai texte SVG : le canevas ignore l'axe optique de la police.
    const ruler = document.createElementNS("http://www.w3.org/2000/svg", "text");
    document.querySelector(".defs")!.append(ruler);
    const measure: Measure = (text, font, size, weight) => {
      ruler.style.cssText = `font:${weight} ${size}px ${font === "name" ? `"Affiche noms";font-variation-settings:"opsz" ${OPTICAL}` : '"Affiche texte";font-variant-numeric:lining-nums tabular-nums'}`;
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
    offer(false);
    $("affiche-etat").textContent = t.posterFailed;
    // Le bouton qui avait le focus vient d'être masqué. Sans effet si l'affiche est déjà fermée.
    $("affiche-reessayer").focus();
  }
}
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
    $("affiche-etat").textContent = t.pngFailed;
  }
});
$("imprimer").addEventListener("click", () => print());
$("fermer").addEventListener("click", () => $<HTMLDialogElement>("affiche").close());
$("affiche").addEventListener("close", () => document.body.classList.remove("printing"));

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
    const next = await (side === "a" ? compare(ref, pair.b.ref) : compare(pair.a.ref, ref));
    show(next, year, "", null, true);
    // Un chargement encore en route ne doit pas remplacer ce choix.
    turn++;
    document.querySelector(".duel")!.removeAttribute("aria-busy");
    $("lien-etat").textContent = "";
    $("lien").hidden = true;
  } });
});

// ------------------------------------------------------------------ départ
const FIRST = { a: pair.a.ref, b: pair.b.ref };
let turn = 0;
/** Un musée absent du fichier : l'autre reste, avec un comparable en face, ou à défaut un musée de départ. */
async function replace(a: string, b: string, unknown: string[]): Promise<{ next: Compare; said: string }> {
  const lost = { a: unknown.includes(a), b: unknown.includes(b) };
  if (lost.a === lost.b) return { next: await compare(FIRST.a, FIRST.b), said: t.goneBoth };
  const kept = lost.a ? b : a;
  const found = await get<view.Similar>(`museums/${kept}/similar?limit=1`);
  const other = found.museums[0]?.ref ?? (kept === FIRST.a ? FIRST.b : FIRST.a);
  return { next: await (lost.a ? compare(other, kept) : compare(kept, other)), said: t.goneReplaced(lost.a ? a : b) };
}
async function load(): Promise<void> {
  const link = decode(location.search), mine = ++turn;
  const wanted = link && link !== "broken" && link.a !== link.b ? link : null;
  const { a, b } = wanted ?? FIRST;
  picked = false;
  document.querySelector(".duel")!.setAttribute("aria-busy", "true");
  // Un lien lent : dire que les musées à l'écran ne sont pas encore ceux du lien. Rien si la réponse vient vite.
  const slow = setTimeout(() => { if (mine === turn && (a !== pair.a.ref || b !== pair.b.ref)) $("etat").textContent = t.loadingPair; }, 400);
  try {
    const [found, { next, said }] = await Promise.all([meta ?? get<Meta>("meta"), compare(a, b).then((next) => ({ next, said: wanted || !link ? "" : link === "broken" ? t.broken : t.same }), (error) => {
      if (error instanceof Refused && error.detail.code === "unknown_museum") return replace(a, b, error.detail.unknown ?? []);
      throw error;
    })]);
    meta = found;
    clearTimeout(slow);
    if (mine !== turn) return;
    // Une année choisie pendant l'attente l'emporte sur celle du lien.
    show(next, picked ? year : wanted?.year ?? null, said || (wanted?.revision && wanted.revision !== next.revision ? t.revised : ""), null);
  } catch (error) {
    console.error(error);
    clearTimeout(slow);
    if (mine !== turn) return;
    // L'adresse demandée reste dans la barre : Réessayer repart d'elle.
    [notice, retry] = [t.error, () => void load()];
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
