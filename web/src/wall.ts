/** Le mur : choisir le musée d'un côté. D'abord les comparables à celui d'en face, puis tous les cadres. */
import { get, Refused } from "./api.ts";
import type { Lang, Meta, Museum, Page, Side } from "./data.ts";
import { nameAt } from "./data.ts";
import { capital, count, TEXT } from "./text.ts";
import * as view from "./view.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PAGE = 60;
interface Room { side: Side; here: Museum; facing: Museum; lang: Lang; meta: Meta | null; hang(ref: string): Promise<void> }

let room: Room;
let shown = 0;
let asking: AbortController | null = null;
let again: () => void = () => {};
let ready = false;

function say(text: string, retry?: () => void): void {
  $("mur-etat").textContent = text;
  $("mur-reessayer").hidden = !retry;
  if (retry) again = retry;
}
function params(offset: number): string {
  const p = new URLSearchParams({ offset: String(offset), limit: String(PAGE) });
  for (const [key, id] of [["q", "mur-nom"], ["region", "mur-region"], ["domain", "mur-domaine"]] as const) {
    const value = $<HTMLInputElement>(id).value.trim();
    if (value) p.set(key, value);
  }
  if ($<HTMLInputElement>("mur-complets").checked) p.set("complete", "true");
  return p.toString();
}
const frames = () => [...$("cadres").querySelectorAll<HTMLButtonElement>("button")];

async function list(more = false): Promise<void> {
  asking?.abort();
  const mine = asking = new AbortController();
  const { lang, side, here, facing } = room, t = TEXT[lang];
  const offset = more ? shown : 0;
  $("cadres").setAttribute("aria-busy", "true");
  try {
    const page = await get<Page>(`museums?${params(offset)}`, mine.signal);
    if (mine !== asking) return;
    const html = page.museums.map((card) => view.frame(card, page.years, side, card.ref === facing.ref ? "facing" : card.ref === here.ref ? "here" : null, lang)).join("");
    if (more) $("cadres").insertAdjacentHTML("beforeend", html); else $("cadres").innerHTML = html;
    shown = offset + page.museums.length;
    // Une seule étape de tabulation pour tout le mur ; les flèches vont d'un cadre à l'autre.
    const all = frames();
    all.forEach((frame, i) => { frame.tabIndex = i === (more ? offset : 0) ? 0 : -1; });
    if (more) all[offset]?.focus();
    $("mur-suite").hidden = shown >= page.total;
    $("mur-suite").textContent = t.moreFrames(count(shown, lang), count(page.total, lang));
    say(page.total ? t.found(page.total, lang) : t.nothing);
  } catch {
    if (mine === asking && !mine.signal.aborted) say(t.wallError, () => void list(more));
  } finally {
    if (mine === asking) $("cadres").removeAttribute("aria-busy");
  }
}
async function comparables(): Promise<void> {
  const { facing, here, lang } = room, t = TEXT[lang], asked = room;
  const box = $("comparables");
  $("comparables-titre").textContent = t.similarTo(capital(nameAt(facing, facing.years.at(-1)!.year).name));
  $("comparables-regle").textContent = t.loading;
  box.innerHTML = "";
  try {
    const found = await get<view.Similar>(`museums/${facing.ref}/similar?limit=9`);
    if (asked !== room) return;
    const kept = found.museums.filter((m) => m.ref !== here.ref).slice(0, 8);
    $("comparables-regle").textContent = kept.length ? t.similarRule : t.noSimilar[found.empty_because ?? "no_match"];
    box.innerHTML = kept.map((m) => view.similar(m, lang)).join("");
  } catch {
    if (asked === room) $("comparables-regle").textContent = t.similarError;
  }
}
async function hang(ref: string): Promise<void> {
  const t = TEXT[room.lang];
  say(t.loading);
  try {
    await room.hang(ref);
    $<HTMLDialogElement>("mur").close();
  } catch (error) {
    if (error instanceof Refused && error.detail.code === "unknown_museum") say(t.gone(ref));
    else say(t.error, () => void hang(ref));
  }
}

function wire(): void {
  ready = true;
  let pause = 0;
  const change = () => {
    clearTimeout(pause);
    pause = window.setTimeout(() => {
      $("comparables-bloc").hidden = ["mur-nom", "mur-region", "mur-domaine"].some((id) => $<HTMLInputElement>(id).value.trim() !== "");
      void list();
    }, 250);
  };
  $("mur-filtres").addEventListener("input", change);
  $("mur-filtres").addEventListener("submit", (event) => event.preventDefault());
  $("mur-suite").addEventListener("click", () => void list(true));
  $("mur-reessayer").addEventListener("click", () => again());
  $("mur-fermer").addEventListener("click", () => $<HTMLDialogElement>("mur").close());
  $("mur").addEventListener("close", () => asking?.abort());
  $("mur").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-ref]");
    if (button && button.getAttribute("aria-disabled") !== "true") void hang(button.dataset.ref!);
  });
  $("cadres").addEventListener("keydown", (event) => {
    const all = frames(), from = all.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    const top = all[0]!.offsetTop, columns = Math.max(1, all.findIndex((frame) => frame.offsetTop > top));
    const to = { ArrowRight: from + 1, ArrowLeft: from - 1, ArrowDown: from + columns, ArrowUp: from - columns, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = all[to];
    if (!next) return;
    all[from]!.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
}

export function openWall(next: Room): void {
  if (!ready) wire();
  const changed = !room || room.side !== next.side || room.here.ref !== next.here.ref || room.facing.ref !== next.facing.ref;
  room = next;
  const { side, facing, lang, meta } = room, t = TEXT[lang];
  const dialog = $("mur") as HTMLDialogElement;
  dialog.classList.toggle("side-a", side === "a");
  dialog.classList.toggle("side-b", side === "b");
  $("mur-titre").textContent = t.chooseSide[side];
  $("mur-face").textContent = t.facing(capital(nameAt(facing, facing.years.at(-1)!.year).name), facing.city);
  for (const [id, items] of [["mur-region", meta?.regions], ["mur-domaine", meta?.domains]] as const) {
    const select = $<HTMLSelectElement>(id);
    if (select.length > 1 || !items) continue;
    for (const { name, museums } of items) select.add(new Option(`${name} (${count(museums, lang)})`, name));
  }
  // À la fermeture, le navigateur rend le focus à l'élément qui l'avait ici. Le reprendre dans « close », qui arrive plus tard, le volerait.
  document.querySelector<HTMLElement>(`[data-change="${side}"]`)!.focus();
  dialog.showModal();
  if (changed || !shown) { void list(); void comparables(); } else say("");
}
