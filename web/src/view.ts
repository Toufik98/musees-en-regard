/** Le face-à-face en HTML. Le build et le navigateur écrivent la même chose. */
import { type Card, type Compare, type Lang, longest, type Museum, nameAt, type Side, type Year, yearOf } from "./data.ts";
import { capital, count, fileName, percent, TEXT, yearNotes } from "./text.ts";

export const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const size = (value: number) => `${Math.round(value * 10_000) / 100}%`;

/** Une année d'un musée : gratuit plein contre l'axe, payant hachuré vers l'extérieur, cadre vide sans donnée. */
export function bar(y: Year, side: Side, max: number): string {
  if (y.total === null) return `<svg class="bar" aria-hidden="true"><rect class="void" x="1" y="1" width="100%" height="100%"/></svg>`;
  const free = y.free! / max, all = y.total / max;
  const at = (from: number, width: number, name: string) => width > 0 ? `<rect class="${name}" x="${size(side === "a" ? 1 - from - width : from)}" width="${size(width)}" height="100%"/>` : "";
  return `<svg class="bar" aria-hidden="true">${at(0, all, "whole")}${at(free, all - free, "paid")}${at(0, free, "free")}</svg>`;
}
const spoken = (y: Year, lang: Lang) => {
  const t = TEXT[lang];
  return y.total === null ? (y.state === "no_data" ? t.empty : t[y.state as "inconsistent" | "duplicate"]) : `${t.entries(count(y.total, lang))}, ${t.freeShare(percent(y.free_share_pct!, lang))}`;
};

export function cartel(museum: Museum, year: number, lang: Lang): string {
  const { name } = nameAt(museum, year);
  const file = fileName(museum, year, lang);
  const long = name.length > 44 ? " long" : name.length > 26 ? " medium" : "";
  return `<h2 class="name${long}">${escape(capital(name))}</h2><p class="city">${escape(museum.city)}${museum.show_ref ? ` <span class="ref">${museum.ref}</span>` : ""}</p>`
    + (file ? `<p class="file">${escape(file)}</p>` : "") + `<p class="domains">${escape(museum.domains.join(", "))}</p>`;
}

export function rows(pair: Compare, chosen: number, lang: Lang): string {
  const max = longest(pair);
  return pair.a.years.map(({ year }) => {
    const [a, b] = [yearOf(pair.a, year), yearOf(pair.b, year)];
    const figures = (y: Year) => `<span class="figures">${y.total === null ? `<span class="none">${TEXT[lang].empty}</span>` : `<b>${count(y.total, lang)}</b> <span>${percent(y.free_share_pct!, lang)}</span>`}</span>`;
    const mark = (y: Year) => (y.state === "usable" && y.notes.length ? "*" : "");
    return `<label class="row"><input type="radio" name="annee" value="${year}"${year === chosen ? " checked" : ""} aria-label="${escape(`${year}. ${pair.a.city} : ${spoken(a, lang)}. ${pair.b.city} : ${spoken(b, lang)}`)}">`
      + `<span class="half a">${figures(a)}${bar(a, "a", max)}</span><span class="year">${year}<i>${mark(a) || mark(b)}</i></span><span class="half b">${bar(b, "b", max)}${figures(b)}</span></label>`;
  }).join("");
}

export function reading(museum: Museum, year: number, lang: Lang): string {
  const t = TEXT[lang], y = yearOf(museum, year);
  const notes = yearNotes(y, lang);
  return `<p class="when">${year}</p>` + (y.total === null ? `<p class="total none">${y.state === "no_data" ? t.empty : ""}</p>`
    : `<p class="total">${count(y.total, lang)}</p><p>${lang === "fr" ? "entrées déclarées" : "reported admissions"}</p><p><strong>${t.freeShare(percent(y.free_share_pct!, lang))}</strong></p><p>${t.split(count(y.free!, lang), count(y.paid!, lang))}</p>`)
    + (notes.length ? `<ul class="notes">${notes.map((n) => `<li>${escape(n)}</li>`).join("")}</ul>` : "");
}

/** Toutes les valeurs exactes de la paire, états compris. */
export function table(pair: Compare, lang: Lang): string {
  const t = TEXT[lang];
  const names = (["a", "b"] as const).map((side) => `${pair[side].city}${pair[side].show_ref || pair.a.city === pair.b.city ? ` ${pair[side].ref}` : ""}`);
  const cells = (y: Year) => y.total === null ? `<td colspan="4">${y.state === "no_data" ? t.empty : t[y.state as "inconsistent" | "duplicate"]}</td>`
    : `<td>${count(y.total, lang)}</td><td>${count(y.free!, lang)}</td><td>${count(y.paid!, lang)}</td><td>${percent(y.free_share_pct!, lang)}</td>`;
  return `<thead><tr><th rowspan="2" scope="col">${t.year}</th>${names.map((name) => `<th colspan="4" scope="colgroup">${escape(name)}</th>`).join("")}</tr><tr>${names.map(() => t.columns.map((c) => `<th scope="col">${c}</th>`).join("")).join("")}</tr></thead>`
    + `<tbody>${pair.a.years.map((y) => `<tr><th scope="row">${y.year}</th>${cells(y)}${cells(yearOf(pair.b, y.year))}</tr>`).join("")}</tbody>`;
}

export interface Similar {
  empty_because: "no_domain" | "no_usable_year" | "no_match" | null;
  museums: { ref: string; name: string; city: string; show_ref: boolean; shared_domains: string[]; shared_years: number; last_shared_year: number; total: number }[];
}
const place = (m: { city: string; show_ref: boolean; ref: string }) => escape(m.city) + (m.show_ref ? ` ${m.ref}` : "");

/** Un cadre du mur : la silhouette du musée, à sa propre échelle, tournée comme de son côté du face-à-face. */
export function frame(card: Card, years: number[], side: Side, hung: "here" | "facing" | null, lang: Lang): string {
  const t = TEXT[lang], max = Math.max(1, ...card.totals.map((n) => n ?? 0)), STEP = 7;
  const bars = years.map((_, i) => {
    const total = card.totals[i], y = i * STEP;
    if (total == null) return `<rect class="void" x="${side === "a" ? "40%" : "0"}" y="${y + 1}" width="60%" height="4"/>`;
    const free = card.free[i]! / max, all = total / max;
    const at = (from: number, width: number, name: string) => width > 0 ? `<rect class="${name}" x="${size(side === "a" ? 1 - from - width : from)}" y="${y}" width="${size(width)}" height="6"/>` : "";
    return at(free, all - free, "paid") + at(0, free, "free");
  }).join("");
  const more = [t.usableYears(card.usable_years, years.length), card.linked ? t.isLinked : "", hung === "here" ? t.hungHere : hung === "facing" ? t.hungFacing : ""].filter(Boolean);
  return `<button type="button" class="frame" data-ref="${card.ref}" tabindex="-1"${hung ? ' aria-disabled="true"' : ""}><svg class="shape" height="${years.length * STEP}" aria-hidden="true">${bars}</svg>`
    + `<span class="who">${escape(capital(card.name))}</span><span class="where">${place(card)}</span>${card.file_name ? `<span class="what">${escape(t.named(card.file_name))}</span>` : ""}<span class="what">${more.join(". ")}</span></button>`;
}
export function similar(m: Similar["museums"][number], lang: Lang): string {
  return `<li><button type="button" class="ticket" data-ref="${m.ref}"><span class="who">${escape(capital(m.name))}</span><span class="where">${place(m)}</span><span class="what">${escape(m.shared_domains.join(", "))}</span><span class="what">${TEXT[lang].similarLine(m.shared_years, m.last_shared_year, count(m.total, lang))}</span></button></li>`;
}
