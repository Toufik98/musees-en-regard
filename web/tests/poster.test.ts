import assert from "node:assert/strict";
import { test } from "node:test";
import type { Compare } from "../src/data.ts";
import { fit, HEIGHT, type Measure, poster, posterText, WIDTH, wrap } from "../src/poster.ts";
import { rows } from "../src/view.ts";
import { change, EMPTY, pair } from "./pair.ts";

/** Largeur moyenne d'une lettre : Node ne sait pas mesurer la police. Les captures vérifient le vrai rendu. */
const measure: Measure = (text, _font, size) => text.length * size * 0.56;
const options = { lang: "fr" as const, address: "https://tferhat.com/projects/musees-en-regard/?a=2903901&b=5603401", sample: false, measure, fonts: null };
const texts = (svg: string) => [...svg.replace(/&#39;/g, "'").matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)" ([^>]*)>([^<]*)</g)].map(([, x, y, size, more, text]) => {
  const width = measure(text!, "text", Number(size), 400), left = more!.includes('"end"') ? Number(x) - width : more!.includes('"middle"') ? Number(x) - width / 2 : Number(x);
  return { text: text!, left, right: left + width, top: Number(y) - Number(size) * 0.72, bottom: Number(y), size: Number(size) };
});

test("C12 : contenu obligatoire, rien d'extérieur, texte équivalent", () => {
  const svg = poster(pair(), options), said = texts(svg).map((t) => t.text).join(" ").replace(/\u00a0/g, " ");
  for (const part of ["Concarneau", "Carnac", "2014-2024 : 11 années communes sur 11", "Fichier du 28 décembre 2026.", "Ministère de la Culture, Licence Ouverte", "tferhat.com/projects/musees-en-regard/", "42 814", "34 933", "Des entrées, pas des visiteurs différents."]) assert.ok(said.includes(part), part);
  assert.doesNotMatch(svg, /<image|href=|url\(http/);
  const words = posterText(pair(), options).join(" ").replace(/\u00a0/g, " ");
  for (const part of ["Musée de la pêche, Concarneau", "2024, 42 814 (43,2 % gratuites)", "Licence Ouverte", options.address]) assert.ok(words.includes(part), part);
});

test("noms longs, années vides et beaucoup de réserves : rien ne se chevauche ni ne sort", () => {
  const dense = (): Compare => {
    const p = pair();
    p.a.names = [{ from: 2014, to: 2024, name: "Galerie d'Anatomie comparée et de Paléontologie (Muséum national d'histoire naturelle)", in_file: false }];
    p.a.file_name = "muséum national d'histoire naturelle";
    for (const year of [2015, 2016, 2018]) change(p, "b", year, EMPTY);
    change(p, "b", 2021, { ...EMPTY, state: "inconsistent" });
    change(p, "a", 2023, { total: 2179270, free: 1222570, paid: 956700, free_share_pct: 56.1, notes: ["perimeter", "share_break"], perimeter: [{ level: "probable", change: "grouping", role: "main", with: [
      { ref: "7510502", name: "galerie de minéralogie et de géologie (muséum national d'histoire naturelle)", city: "Paris" }, { ref: "7510503", name: "grande galerie de l'évolution (muséum national d'histoire naturelle)", city: "Paris" }] }] });
    change(p, "a", 2024, { free: 0, free_share_pct: 0, notes: ["free_zero"] });
    return p;
  };
  for (const p of [pair(), dense()]) for (const lang of ["fr", "en"] as const) {
    const all = texts(poster(p, { ...options, lang }));
    for (const t of all) assert.ok(t.left >= 30 && t.right <= WIDTH - 30 && t.top >= 30 && t.bottom <= HEIGHT, `${t.text} sort : ${t.left}, ${t.right}`);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${lang} : « ${a.text} » sur « ${b.text} »`)));
  }
});

test("aucune entrée gratuite déclarée : le mot « gratuite » est à côté du total, sans élargir les barres au-delà du cadre", () => {
  for (const [lang, said] of [["fr", "aucune gratuite déclarée"], ["en", "none reported as free"]] as const) {
    // La plus grande barre porte aussi le libellé le plus long.
    const all = texts(poster(change(pair(), "a", 2024, { total: 2179270, free: 0, paid: 2179270, free_share_pct: 0, notes: ["free_zero"] }), { ...options, lang }));
    assert.equal(all.filter((t) => t.text === said).length, 1);
    for (const t of all) assert.ok(t.left >= 30 && t.right <= WIDTH - 30, `${t.text} sort : ${t.left}, ${t.right}`);
  }
});

test("coupe des noms", () => {
  assert.deepEqual(wrap("musée de la pêche", 10, (s) => s.length), ["musée de", "la pêche"]);
  assert.deepEqual(wrap("anticonstitutionnellement oui", 10, (s) => s.length), ["anticonstitutionnellement", "oui"]);
  const { size, lines } = fit("Musée de préhistoire Miln-le-Rouzic", 394, 250, measure);
  assert.ok(lines.every((line) => measure(line, "name", size, 600) <= 394));
});

test("face-à-face : un cadre vide, jamais une barre nulle", () => {
  const html = rows(change(pair(), "b", 2016, EMPTY), 2024, "fr");
  assert.equal(html.match(/class="void"/g)?.length, 1);
  assert.match(html, /aria-label="2016\. Musée de la pêche : [^"]*gratuites\. Musée de préhistoire Miln-le-Rouzic : Sans donnée"/);
  assert.doesNotMatch(html, /width="0%"/);
});
