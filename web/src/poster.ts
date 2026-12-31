/** L'affiche : un SVG autonome au format A3 portrait, dessiné dans le navigateur du visiteur, sans serveur.
 * Repère de 1000 sur 1414. Les lettres sont embarquées : le fichier s'ouvre et s'imprime partout pareil. */
import { type Compare, type Lang, longest, nameAt, type Side, type Year, yearOf } from "./data.ts";
import { besideTotal, capital, claimIn, count, evolution, evolutionOf, freeShare, label, list, longDate, pairNotes, sentence, TEXT } from "./text.ts";
import { escape } from "./view.ts";

export const WIDTH = 1000, HEIGHT = 1414;
export type Measure = (text: string, font: "name" | "text", size: number, weight: number) => number;
export interface PosterOptions { lang: Lang; address: string; sample: boolean; measure: Measure; fonts: { name: string; text: string } | null }

/** Dessin des petits corps, même en grand : les traits fins et les traits d'union tiennent à l'impression et à l'écran. */
export const OPTICAL = 20;
const LEADING = 1.12;
const WALL = "#7a1f2b", INK = "#1a1a1a";
const COLOUR = { a: "#1d3fbb", b: "#9a5b00" } as const;

/** Coupe aux espaces ; un mot plus large que la ligne reste entier, à l'appelant de réduire le corps. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
/** Le plus grand corps où le nom tient dans sa moitié. */
export function fit(name: string, width: number, height: number, measure: Measure): { size: number; lines: string[] } {
  for (let size = 92; ; size -= 2) {
    const of = (text: string) => measure(text, "name", size, 600);
    const lines = wrap(name, width, of);
    if (size <= 22 || (lines.length * size * LEADING <= height && lines.every((line) => of(line) <= width))) return { size, lines };
  }
}

export function poster(pair: Compare, options: PosterOptions): string {
  const { lang, measure } = options;
  const t = TEXT[lang], fr = lang === "fr";
  const year = pair.shared_years.at(-1)!;
  const years = pair.a.years;
  const text = (x: number, y: number, content: string, size: number, more = "") => `<text x="${x}" y="${Math.round(y * 10) / 10}" font-size="${size}" ${more}>${escape(content)}</text>`;
  const out: string[] = [];

  // Réserves et source : posées depuis le bas, le dessin prend la place qui reste.
  const FRAME = 30, BAND = 124, floor = HEIGHT - BAND;
  const states = new Set([...pair.a.years, ...pair.b.years].map((y) => y.state));
  const notes = pairNotes(pair, lang);
  const general = [
    `${t.unit} ${t.noEffect}`,
    ...(states.has("no_data") ? [`${fr ? "Cadre vide\u00a0: sans donnée." : "Empty frame: no data."} ${t.noReason}`] : []),
    ...(years.some((y) => y.year === 2020 || y.year === 2021) ? [t.disrupted] : []),
    ...notes.both,
    ...(options.sample ? [t.sample] : []),
  ];
  // Les réserves d'un musée se suivent sous son nom, écrit une fois.
  const flow = (text: string, width: number, body: number, weight = 400) => text ? wrap(text, width, (s) => measure(s, "text", body, weight)) : [];
  const layout = (body: number) => [
    ...notes.museums.flatMap((m) => [
      ...flow(m.name, 860, body, 600).map((line) => ({ line, style: `font-weight="600" fill="${COLOUR[m.side]}"` })),
      ...flow(m.notes.join(" "), 860, body).map((line) => ({ line, style: 'fill="#444"' })),
    ]),
    ...flow(general.join(" "), 860, body).map((line) => ({ line, style: 'fill="#444"' })),
  ];
  // Beaucoup de réserves : un corps plus petit, encore lisible sur une page A4, et des noms moins hauts.
  const dense = layout(15.5).length > 7, small = dense ? 13.5 : 15.5, leading = small * 1.36;
  const lines = layout(small);
  const notesTop = floor - 34 - (lines.length - 1) * leading;

  // Le chiffre de chaque musée, sous ses barres : son nom, sa part gratuite, son évolution.
  const claims = (["a", "b"] as const).map((side) => [
    ...flow(label(pair, side, year), 412, 17, 600).map((line) => ({ line, size: 17, step: 24, style: `font-weight="600" fill="${COLOUR[side]}"` })),
    ...flow(claimIn(yearOf(pair[side], year), lang), 412, 23, 600).map((line) => ({ line, size: 23, step: 30, style: `font-weight="600" fill="${INK}"` })),
    ...flow(evolutionOf(pair, side, lang), 412, 16, 400).map((line) => ({ line, size: 16, step: 22, style: `fill="${INK}"` })),
  ]);
  const claimTop = notesTop - 34 - Math.max(...claims.map((c) => c.reduce((sum, l) => sum + l.step, 0)));

  out.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="${WALL}"/>`, `<rect x="${FRAME}" y="${FRAME}" width="${WIDTH - 2 * FRAME}" height="${floor - FRAME}" fill="#fff"/>`);

  // Les deux noms, de part et d'autre de l'axe.
  const half = 394;
  const names = (["a", "b"] as const).map((side) => fit(capital(nameAt(pair[side], year).name), half, dense ? 180 : 250, measure));
  const size = Math.min(names[0]!.size, names[1]!.size);
  // Même corps des deux côtés, sauf si l'un des noms est bien plus long. Le bloc le plus haut part du haut de la feuille.
  const set = names.map(({ size: full }, i) => {
    const own = full > size * 1.5 ? Math.round(size * 1.5) : size;
    return { own, cut: wrap(capital(nameAt(pair[i ? "b" : "a"], year).name), half, (s) => measure(s, "name", own, 600)) };
  });
  const base = 78 + Math.max(...set.map(({ own, cut }) => own * 0.76 + (cut.length - 1) * own * LEADING));
  (["a", "b"] as const).forEach((side, i) => {
    const x = side === "a" ? 464 : 536, anchor = side === "a" ? ' text-anchor="end"' : "";
    const { own, cut } = set[i]!;
    cut.forEach((line, n) => out.push(text(x, base - (cut.length - 1 - n) * own * LEADING, line, own, `class="n" fill="${COLOUR[side]}"${anchor}`)));
    out.push(text(x, base + 48, pair[side].city + (pair[side].show_ref ? ` ${pair[side].ref}` : ""), 23, `font-weight="500" fill="${INK}"${anchor}`));
  });

  // Une ligne par année.
  const top = base + 84, step = Math.min(74, (claimTop - 78 - top) / years.length), thick = step * 0.72, max = longest(pair);
  // Lignes serrées : le total et la part passent sur une seule ligne, sauf « aucune gratuite déclarée », trop long.
  const tight = thick < 36;
  const beside = (entry: Year) => {
    const total = count(entry.total!, lang) + (entry.notes.length ? "*" : ""), part = besideTotal(entry, lang), inline = tight && entry.free !== 0;
    const [big, little] = inline ? [17, 14.5] : tight ? [15, 12.5] : [19, 15.5];
    const gap = measure(total, "text", big, 600) + 9, wide = measure(part, "text", little, 600);
    return { total, part, inline, big, little, gap, reach: inline ? gap + wide : Math.max(gap, wide) };
  };
  // Une seule échelle : la barre la plus longue laisse à chaque année la place de ses mots.
  const LONG = Math.min(tight ? 215 : 290, ...[...pair.a.years, ...pair.b.years].filter((y) => y.total !== null).map((y) => (393 - beside(y).reach) * max / y.total!));
  years.forEach(({ year: y }, i) => {
    const at = top + i * step, middle = at + thick / 2;
    out.push(text(500, middle + 8, String(y), 23, `font-weight="600" text-anchor="middle" fill="${INK}"`));
    for (const side of ["a", "b"] as const) {
      const entry = yearOf(pair[side], y), dir = side === "a" ? -1 : 1, start = 500 + dir * 40;
      const box = (from: number, width: number, style: string) => `<rect x="${(dir < 0 ? start - from - width : start + from).toFixed(1)}" y="${at.toFixed(1)}" width="${width.toFixed(1)}" height="${thick.toFixed(1)}" ${style}/>`;
      const anchor = side === "a" ? ' text-anchor="end"' : "";
      if (entry.total === null) {
        out.push(box(0, LONG, `fill="none" stroke="${COLOUR[side]}" stroke-width="1.5" stroke-dasharray="6 5"`));
        const why = entry.state === "no_data" ? t.empty : fr ? (entry.state === "duplicate" ? "Deux déclarations" : "Total incohérent") : entry.state === "duplicate" ? "Two entries" : "Total mismatch";
        out.push(text(start + dir * 14, middle + 5.5, why, 16, `fill="${INK}"${anchor}`));
        continue;
      }
      const all = (entry.total / max) * LONG, free = (entry.free! / max) * LONG;
      if (all - free > 0) out.push(box(free, all - free, `fill="url(#h${side})" stroke="${COLOUR[side]}" stroke-width="1.5"`));
      if (free > 0) out.push(box(0, free, `fill="${COLOUR[side]}" stroke="${COLOUR[side]}" stroke-width="1.5"`));
      const edge = start + dir * (all + 12);
      const { total, part, inline, big, little, gap } = beside(entry);
      out.push(text(edge, middle + (inline ? 6 : -1), total, big, `font-weight="600" fill="${INK}"${anchor}`),
        text(inline ? edge + dir * gap : edge, middle + (inline ? 6 : little + 0.5), part, little, `fill="${COLOUR[side]}" font-weight="600"${anchor}`));
    }
  });

  // Légende, sur l'axe.
  const key = claimTop - 48;
  const legend: [string, string][] = [["free", t.free], ["paid", t.paid]];
  if (states.has("no_data")) legend.push(["void", t.empty]);
  const widths = legend.map(([, name]) => 78 + measure(name, "text", 17, 400) + 34);
  let x = 500 - (widths.reduce((sum, w) => sum + w, 0) - 34) / 2;
  legend.forEach(([kind, name], i) => {
    (["a", "b"] as const).forEach((side: Side, j) => out.push(`<rect x="${(x + j * 34).toFixed(1)}" y="${key - 14}" width="30" height="17" stroke="${COLOUR[side]}" stroke-width="1.5" ${kind === "void" ? 'fill="none" stroke-dasharray="4 3"' : `fill="${kind === "free" ? COLOUR[side] : `url(#h${side})`}"`}/>`));
    out.push(text(x + 76, key, name, 17, `fill="${INK}"`));
    x += widths[i]!;
  });

  claims.forEach((column, i) => {
    let y = claimTop;
    for (const { line, size, step, style } of column) out.push(text(i ? 518 : 70, (y += step) - 6, line, size, style));
  });
  lines.forEach(({ line, style }, i) => out.push(text(70, notesTop + i * leading, line, small, style)));

  // Le cartel, sur le mur.
  const { period } = pair.poster;
  out.push(text(70, floor + 48, t.title, 38, 'class="n" fill="#fff"'));
  out.push(text(930, floor + 48, `${period!.from}-${period!.to}${fr ? "\u00a0" : ""}: ${t.coverage(pair.coverage.shared, pair.coverage.total)}`, 17, 'font-weight="600" text-anchor="end" fill="#fff"'));
  out.push(text(70, floor + 78, t.credit(longDate(pair.poster.file_date, lang)), 17, 'fill="#fff"'));
  out.push(text(70, floor + 101, options.address, 15.5, 'fill="#fff"'));

  const hatch = (side: Side) => `<pattern id="h${side}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(${side === "a" ? 45 : -45})"><rect width="2.4" height="7" fill="${COLOUR[side]}"/></pattern>`;
  const faces = options.fonts ? `@font-face{font-family:"Affiche nom";src:url(${options.fonts.name}) format("woff2");font-weight:400 900}@font-face{font-family:"Affiche texte";src:url(${options.fonts.text}) format("woff2");font-weight:100 900}` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="420mm" viewBox="0 0 ${WIDTH} ${HEIGHT}" lang="${lang}"><title>${escape(`${t.title} : ${capital(pair.a.name)}, ${pair.a.city} ; ${capital(pair.b.name)}, ${pair.b.city}`)}</title><defs><style>${faces}text{font-family:"Affiche texte","Work Sans",Arial,sans-serif;font-variant-numeric:lining-nums tabular-nums}.n{font-family:"Affiche nom","Bodoni Moda",Georgia,serif;font-weight:600;font-variant-numeric:normal;font-variation-settings:"opsz" ${OPTICAL}}</style>${hatch("a")}${hatch("b")}</defs>${out.join("")}</svg>`;
}

/** Le même contenu, en texte : pour qui ne voit pas l'image. */
export function posterText(pair: Compare, options: Pick<PosterOptions, "lang" | "address" | "sample">): string[] {
  const { lang } = options;
  const t = TEXT[lang], fr = lang === "fr", year = pair.shared_years.at(-1)!, notes = pairNotes(pair, lang);
  const line = (side: Side) => {
    const m = pair[side];
    return `${capital(nameAt(m, year).name)}, ${m.city}${fr ? "\u00a0" : ""}: ${m.years.map((y) => `${y.year}, ${y.total === null ? (y.state === "no_data" ? t.empty : t[y.state as "inconsistent" | "duplicate"]).toLowerCase() : `${count(y.total, lang)} (${freeShare(y, lang)})`}`).join(" ; ")}.`;
  };
  const empty = list([...new Set([...pair.a.years, ...pair.b.years].filter((y) => y.state === "no_data").map((y) => y.year))].sort(), lang);
  return [line("a"), line("b"), sentence(pair, year, lang), evolution(pair, lang), `${t.coverage(pair.coverage.shared, pair.coverage.total)}.`, empty ? `${t.empty}${fr ? "\u00a0" : ""}: ${empty}. ${t.noReason}` : "", `${t.unit} ${t.noEffect}`, t.disrupted, ...notes.museums.map((m) => `${m.name}${fr ? "\u00a0" : ""}: ${m.notes.join(" ")}`), ...notes.both,
    options.sample ? t.sample : "", t.credit(longDate(pair.poster.file_date, lang)), options.address].filter(Boolean);
}
