import assert from "node:assert/strict";
import { test } from "node:test";
import type { Compare } from "../src/data.ts";
import { decode, withYear } from "../src/link.ts";
import { method } from "../src/method.ts";
import { count, evolution, evolutionOf, longDate, pairNotes, perimeter, sentence, share, TEXT, yearNotes } from "../src/text.ts";
import { rows, table, tied } from "../src/view.ts";
import { change, EMPTY, meta, pair } from "./pair.ts";

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

test("C1 et C2 : phrase et évolution de la paire de départ, dans les deux langues", () => {
  assert.equal(plain(sentence(pair(), 2024, "fr")), "Musée de la pêche, 43,2 % d'entrées gratuites en 2024. Musée de préhistoire Miln-le-Rouzic, 14,8 %.");
  assert.equal(plain(sentence(pair(), 2024, "en")), "Musée de la pêche, 43.2% free admissions in 2024. Musée de préhistoire Miln-le-Rouzic, 14.8%.");
  assert.equal(plain(evolution(pair(), "fr")), "Entrées déclarées de 2019 à 2024 : Musée de la pêche, +0,8 % ; Musée de préhistoire Miln-le-Rouzic, −4,8 %.");
  assert.equal(plain(count(1246, "fr")), "1 246");
});

test("une année vide n'est ni un zéro ni expliquée", () => {
  const p = change(pair(), "b", 2024, EMPTY);
  assert.equal(plain(sentence(p, 2024, "fr")), "Musée de la pêche, 43,2 % d'entrées gratuites en 2024. Musée de préhistoire Miln-le-Rouzic, pas de donnée utilisable.");
  const q = change(pair(), "a", 2024, EMPTY);
  assert.equal(plain(sentence(q, 2024, "fr")), "Musée de la pêche, pas de donnée utilisable en 2024. Musée de préhistoire Miln-le-Rouzic, 14,8 % d'entrées gratuites.");
  change(p, "a", 2024, EMPTY);
  assert.equal(sentence(p, 2024, "fr"), "En 2024, aucun des deux musées n'a de donnée utilisable.");
  assert.deepEqual(yearNotes(p.a.years.at(-1)!, "fr"), ["Ces chiffres ne disent pas pourquoi."]);
  change(p, "a", 2024, { missing: { reason: "published_zero", workbook: "closed", workbook_total: null } });
  assert.deepEqual(yearNotes(p.a.years.at(-1)!, "fr"), ["Ces chiffres ne disent pas pourquoi.", "Le classeur 2001-2016 porte le code F (fermé)."]);
  change(p, "a", 2024, { missing: { reason: "no_row", workbook: "not_communicated", workbook_total: null } });
  assert.deepEqual(yearNotes(p.a.years.at(-1)!, "fr"), ["Ces chiffres ne disent pas pourquoi.", "Le classeur 2001-2016 porte le code NC (non communiqué)."]);
});

test("année vide : le nombre du classeur est cité, et ne change ni la phrase, ni l'évolution, ni les barres", () => {
  const without = change(pair(), "a", 2015, EMPTY), cited = change(pair(), "a", 2015, { ...EMPTY, missing: { reason: "no_row", workbook: "number", workbook_total: 64708 } });
  const of = (p: Compare, lang: "fr" | "en") => yearNotes(p.a.years.find((y) => y.year === 2015)!, lang).map(plain);
  assert.deepEqual(of(cited, "fr"), ["Ces chiffres ne disent pas pourquoi.", "Le classeur 2001-2016 du ministère indique 64 708 entrées pour cette année. Ce nombre n'entre dans aucun calcul."]);
  assert.deepEqual(of(cited, "en"), ["These figures do not say why.", "The ministry's 2001-2016 workbook gives 64,708 admissions for this year. This number is not used in any calculation."]);
  // Entrées comptées sur une autre ligne : l'API ne donne pas le nombre, rien n'est cité.
  assert.deepEqual(of(change(pair(), "a", 2015, { ...EMPTY, missing: { reason: "no_row", workbook: "number", workbook_total: null } }), "fr"), ["Ces chiffres ne disent pas pourquoi."]);
  for (const write of [(p: Compare) => sentence(p, 2024, "fr"), (p: Compare) => evolution(p, "fr"), (p: Compare) => JSON.stringify(pairNotes(p, "fr")), (p: Compare) => rows(p, 2015, "fr"), (p: Compare) => table(p, "fr")]) assert.equal(write(cited), write(without));
});

test("C8 : zéro entrée gratuite déclarée ne devient pas une part de 0 %", () => {
  const p = change(pair(), "a", 2024, { free: 0, paid: 42814, free_share_pct: 0, notes: ["free_zero"] });
  assert.equal(plain(sentence(p, 2024, "fr")), "Musée de la pêche, aucune entrée gratuite déclarée en 2024. Musée de préhistoire Miln-le-Rouzic, 14,8 % d'entrées gratuites.");
  assert.equal(plain(sentence(p, 2024, "en")), "Musée de la pêche, no free admissions reported in 2024. Musée de préhistoire Miln-le-Rouzic, 14.8% free admissions.");
  assert.deepEqual(pairNotes(p, "fr").museums.map((m) => [m.side, m.name, m.notes.map(plain)]), [["a", "Musée de la pêche", ["2024 : aucune entrée gratuite déclarée, nulle ou non mesurée."]]]);
});

test("100 % seulement si aucune entrée n'est payante", () => {
  const y = pair().a.years[0]!;
  assert.equal(plain(share({ ...y, total: 12000, free: 12000, paid: 0, free_share_pct: 100 }, "fr")), "100 %");
  assert.equal(plain(share({ ...y, total: 16479, free: 16478, paid: 1, free_share_pct: 100 }, "fr")), "100,0 %");
  assert.equal(share({ ...y, free: 0, free_share_pct: 0 }, "en"), "none reported");
  assert.equal(share({ ...y, free: 0, free_share_pct: 0 }, "fr"), "aucune déclarée");
  // Quelques entrées gratuites ne sont pas un zéro déclaré.
  assert.equal(plain(share({ ...y, total: 50000, free: 12, paid: 49988, free_share_pct: 0 }, "fr")), "moins de 0,1 %");
  assert.equal(share({ ...y, total: 26327, free: 4, paid: 26323, free_share_pct: 0 }, "en"), "under 0.1%");
});

test("le musée est nommé, jamais sa ville seule ; deux noms pareils se distinguent", () => {
  const p = pair();
  p.shared_years = [];
  assert.equal(sentence(p, 2024, "fr"), TEXT.fr.noShared);
  const same = (city: string) => {
    const q = pair();
    q.b.names = q.a.names.map((n) => ({ ...n }));
    q.b.city = city;
    return plain(sentence(q, 2024, "fr"));
  };
  assert.equal(same("Carnac"), "Musée de la pêche (Concarneau), 43,2 % d'entrées gratuites en 2024. Musée de la pêche (Carnac), 14,8 %.");
  assert.equal(same("Concarneau"), "Musée de la pêche (2903901), 43,2 % d'entrées gratuites en 2024. Musée de la pêche (5603401), 14,8 %.");
});

test("noms : majuscule initiale partout, noms composés d'un seul tenant", () => {
  const p = change(pair(), "a", 2022, { perimeter: [{ level: "probable", change: "grouping", role: "main", with: [{ ref: "7511609", name: "musée de l'homme", city: "Paris" }] }] });
  p.b.names = [{ from: 2014, to: 2021, name: "galerie d'anatomie", in_file: false }, { from: 2022, to: 2024, name: "muséum", in_file: true }];
  const said = pairNotes(p, "fr").museums.map((m) => plain(m.notes.join(" ")));
  assert.match(said[0]!, /comprend probablement aussi Musée de l'homme \(Paris\)/);
  assert.match(said[1]!, /désigne : Galerie d'anatomie\./);
  const twin = change(pair(), "a", 2018, { perimeter: [{ level: "probable", change: "grouping", role: "main", with: [{ ref: "1610202", name: "musée de la pêche", city: "Cognac" }] }] });
  assert.match(plain(pairNotes(twin, "fr").museums[0]!.notes[0]!), /aussi Musée de la pêche \(Cognac, 1610202\)/);
  assert.equal(tied("Musée Miln-le-Rouzic"), 'Musée <span class="tied">Miln-le-Rouzic</span>');
  assert.equal(tied("Miln-le-Rouzic, 14,8 %."), '<span class="tied">Miln-le-Rouzic</span>, 14,8 %.');
  assert.equal(tied("Saintes-Maries-de-la-Mer <b>"), "Saintes-Maries-de-la-Mer &lt;b&gt;");
});

test("périmètre : prouvé et probable ne s'écrivent pas pareil, et suivent le pourcentage", () => {
  const other = [{ ref: "0000000", name: "maison", city: "Lyon" }];
  assert.equal(plain(perimeter({ level: "proven", change: "grouping", role: "main", with: other }, "fr")), "Le périmètre compté a changé : le total comprend aussi Maison (Lyon).");
  for (const change of ["grouping", "split", "transfer"] as const) for (const role of ["main", "linked"] as const) {
    assert.match(perimeter({ level: "probable", change, role, with: other }, "fr"), /probablement/);
    assert.match(perimeter({ level: "probable", change, role, with: other }, "en"), /probably/);
    assert.doesNotMatch(perimeter({ level: "proven", change, role, with: other }, "fr"), /probable/);
  }
  const p = pair();
  p.evolution!.a.perimeter_changed = true;
  assert.match(evolution(p, "fr"), /\+0,8.% \(périmètre changé .*ce n'est pas une évolution de la fréquentation\)/);
});

test("même total : le musée cité est nommé, ou donné par sa référence si son nom manque", () => {
  const p = change(pair(), "a", 2022, { notes: ["identical_total"], identical_total_with: ["5618102"] }), y = p.a.years.find((e) => e.year === 2022)!;
  const others = [{ ref: "5618102", name: "musée de la Compagnie des Indes", city: "Port-Louis" }];
  assert.deepEqual(yearNotes(y, "fr", "", others), ["Même total que Musée de la Compagnie des Indes (Port-Louis)."]);
  assert.deepEqual(yearNotes(y, "en"), ["Same total as 5618102."]);
  p.others = others;
  assert.deepEqual(pairNotes(p, "fr").museums[0]!.notes.map(plain), ["2022 : même total que Musée de la Compagnie des Indes (Port-Louis)."]);
});

test("champs que l'API peut laisser vides : rien d'inventé à la place", () => {
  assert.equal(TEXT.fr.credit(longDate(null, "fr")), "Ministère de la Culture, Licence Ouverte.");
  const m = meta();
  Object.assign(m.findings, { since_2019: null, size: null, free_share: [] });
  m.files.workbook!.published_at = null;
  for (const lang of ["fr", "en"] as const) assert.doesNotMatch(method(m, lang), /1970|undefined|\bnull\b|NaN/);
  assert.equal(perimeter({ level: "proven", change: "split", role: "linked", with: [{ ref: "0000000", name: null, city: null }] }, "en"), "Its admissions are counted separately again from: 0000000.");
});

test("écart de trois fois ou plus : les deux nombres, une phrase neutre ou le code du classeur", () => {
  const p = pair();
  Object.assign(p.evolution!.a, { total_from: 7870, total_to: 874743, total_change_pct: 11014.9 });
  assert.equal(plain(evolution(p, "fr")), "Entrées déclarées de 2019 à 2024 : Musée de la pêche, 7 870 entrées en 2019, 874 743 en 2024 ; Musée de préhistoire Miln-le-Rouzic, −4,8 %. Musée de la pêche : écart très fort entre ces deux années. Ces chiffres ne disent pas pourquoi.");
  assert.equal(plain(evolutionOf(p, "a", "en")), "Reported admissions from 2019 to 2024: 7,870 admissions in 2019, 874,743 in 2024. Very large difference between these two years. These figures do not say why.");
  Object.assign(p.evolution!.b, { total_from: 300, total_to: 100, total_change_pct: -66.7 });
  assert.match(plain(evolution(p, "fr")), /300 entrées en 2019, 100 en 2024\. Écart très fort entre ces deux années. Ces chiffres ne disent pas pourquoi\.$/);
  // Juste sous le seuil : le pourcentage reste.
  for (const [from, to, pct] of [[1000, 2999, 199.9], [2999, 1000, -66.7]] as const) {
    Object.assign(p.evolution!.b, { total_from: from, total_to: to, total_change_pct: pct });
    assert.doesNotMatch(evolutionOf(p, "b", "fr"), /Écart|entrées en/);
  }
  // Un code du classeur entre les deux années se lirait comme une explication : il reste dans la lecture de son année.
  change(p, "a", 2016, { ...EMPTY, missing: { reason: "published_zero", workbook: "closed", workbook_total: null } });
  p.evolution!.from = 2014;
  assert.doesNotMatch(evolutionOf(p, "a", "fr"), /classeur|fermé/);
  // Un périmètre changé est déjà une réserve plus précise.
  p.evolution!.a.perimeter_changed = true;
  assert.match(evolutionOf(p, "a", "fr"), /périmètre changé/);
  assert.doesNotMatch(evolutionOf(p, "a", "fr"), /Écart/);
});

test("C14 : mots à ne pas écrire", () => {
  const all = [TEXT.fr, TEXT.en].flatMap((t) => Object.values(t).flatMap((v) => typeof v === "string" ? [v] : typeof v === "function" ? [String(v)] : Object.values(v as object)));
  const pages = [...all, method(meta(), "fr"), method(meta(), "en")].join("\n");
  assert.doesNotMatch(pages, /grâce à|à cause de|attire|inversion|son public|les musées français|0 entrée|thanks to|because of|attracts?\b/i);
  // Le mot n'apparaît que pour dire que ce ne sont pas des visiteurs.
  for (const line of pages.split("\n").filter((l) => /visiteurs|visitors/.test(l))) assert.match(line, /pas des visiteurs différents|not individual visitors/);
  assert.match(method(meta(), "fr"), /entre 4 et 5 %/);
  assert.doesNotMatch(method(meta(), "fr"), /[47],[0-9]\s%, une fois/);
});

test("méthode : le calcul fait à la main disparaît si le fichier avance", () => {
  const m = meta();
  m.findings.since_2019!.to = 2025;
  assert.doesNotMatch(method(m, "fr"), /entre 4 et 5/);
  assert.doesNotMatch(method(m, "en"), /between 4 and 5/);
});

test("lien : lu, refusé, réécrit avec l'année", () => {
  assert.deepEqual(decode("?a=2903901&b=2A14201&y=2019&snap=0aa4ab8bb94b"), { a: "2903901", b: "2A14201", year: 2019, revision: "0aa4ab8bb94b" });
  assert.equal(decode("?a=810501&b=5603401") === "broken", false);
  for (const bad of ["?a=2903901", "?a=2903901&b=<b>", "?a=2903901&b=5603401&y=24", "?a=2903901&b=5603401&snap=zz"]) assert.equal(decode(bad), "broken");
  assert.equal(decode("?utm_source=x"), null);
  assert.equal(withYear(pair().poster.link, 2016), "?a=2903901&b=5603401&y=2016&snap=0aa4ab8bb94b");
});
