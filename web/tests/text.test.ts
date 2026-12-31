import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, withYear } from "../src/link.ts";
import { method } from "../src/method.ts";
import { count, evolution, pairNotes, perimeter, sentence, TEXT, yearNotes } from "../src/text.ts";
import { change, EMPTY, meta, pair } from "./pair.ts";

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

test("C1 et C2 : phrase et évolution de la paire de départ, dans les deux langues", () => {
  assert.equal(plain(sentence(pair(), 2024, "fr")), "En 2024, 43,2 % des entrées déclarées sont gratuites à Concarneau, 14,8 % à Carnac.");
  assert.equal(sentence(pair(), 2024, "en"), "In 2024, 43.2% of reported admissions are free in Concarneau, 14.8% in Carnac.");
  assert.equal(plain(evolution(pair(), "fr")), "De 2019 à 2024, entrées déclarées : +0,8 % à Concarneau, −4,8 % à Carnac.");
  assert.equal(plain(count(1246, "fr")), "1 246");
});

test("une année vide n'est ni un zéro ni expliquée", () => {
  const p = change(pair(), "b", 2024, EMPTY);
  assert.equal(plain(sentence(p, 2024, "fr")), "En 2024, 43,2 % des entrées déclarées sont gratuites à Concarneau. À Carnac, pas de donnée utilisable.");
  change(p, "a", 2024, EMPTY);
  assert.equal(sentence(p, 2024, "fr"), "En 2024, aucun des deux musées n'a de donnée utilisable.");
  assert.deepEqual(yearNotes(p.a.years.at(-1)!, "fr"), ["Le fichier ne dit pas pourquoi."]);
  change(p, "a", 2024, { missing: { reason: "published_zero", workbook: "closed" } });
  assert.deepEqual(yearNotes(p.a.years.at(-1)!, "fr"), ["Le fichier ne dit pas pourquoi.", "Le classeur 2001-2016 porte le code F (fermé)."]);
});

test("C8 : zéro entrée gratuite déclarée ne devient pas une part de 0 %", () => {
  const p = change(pair(), "a", 2024, { free: 0, paid: 42814, free_share_pct: 0, notes: ["free_zero"] });
  assert.equal(plain(sentence(p, 2024, "fr")), "En 2024, aucune entrée gratuite n'est déclarée à Concarneau ; 14,8 % des entrées déclarées sont gratuites à Carnac.");
  assert.match(sentence(p, 2024, "en"), /^In 2024, no free admissions are reported in Concarneau; 14\.8% of/);
  change(p, "b", 2024, EMPTY);
  assert.equal(sentence(p, 2024, "fr"), "En 2024, aucune entrée gratuite n'est déclarée à Concarneau. À Carnac, pas de donnée utilisable.");
  assert.ok(pairNotes(p, "fr").some((n) => n.includes("nulle ou non mesurée")));
});

test("aucune année commune ; même ville : le nom, puis la référence", () => {
  const p = pair();
  p.shared_years = [];
  assert.equal(sentence(p, 2024, "fr"), TEXT.fr.noShared);
  const q = pair();
  q.b.city = q.a.city;
  assert.match(sentence(q, 2024, "fr"), /pour Musée de la pêche, .* pour Musée de préhistoire/);
});

test("périmètre : prouvé et probable ne s'écrivent pas pareil, et suivent le pourcentage", () => {
  const other = [{ ref: "0000000", name: "maison", city: "Lyon" }];
  assert.equal(plain(perimeter({ level: "proven", change: "grouping", role: "main", with: other }, "fr")), "Le périmètre compté a changé : le total comprend aussi maison (Lyon).");
  for (const change of ["grouping", "split", "transfer"] as const) for (const role of ["main", "linked"] as const) {
    assert.match(perimeter({ level: "probable", change, role, with: other }, "fr"), /probablement/);
    assert.match(perimeter({ level: "probable", change, role, with: other }, "en"), /probably/);
    assert.doesNotMatch(perimeter({ level: "proven", change, role, with: other }, "fr"), /probable/);
  }
  const p = pair();
  p.evolution!.a.perimeter_changed = true;
  assert.match(evolution(p, "fr"), /Concarneau \(périmètre changé .*ce n'est pas une évolution de la fréquentation\)/);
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
  m.findings.since_2019.to = 2025;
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
