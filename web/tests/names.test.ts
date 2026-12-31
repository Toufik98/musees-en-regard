import assert from "node:assert/strict";
import { test } from "node:test";
import { hyphenate, step, whole } from "../src/names.ts";

const cut = (word: string) => hyphenate(word).replaceAll("\u00ad", "|");

test("césure : entre deux syllabes, jamais devant une syllabe muette ni après une lettre seule", () => {
  for (const [word, said] of [["archéologique", "archéo|lo|gique"], ["d'interprétation", "d'inter|pré|ta|tion"], ["méditerranéenne", "médi|ter|ra|néenne"], ["hydroélectriques", "hydro|élec|triques"],
    ["ethnographie", "eth|no|gra|phie"], ["Montgailhard", "Mont|gail|hard"], ["l'Approuague", "l'Ap|prouague"], ["(Établissement", "(Éta|blis|se|ment"], ["musée", "musée"]] as const) assert.equal(cut(word), said);
});

test("un mot qui tient reste entier ; sinon il se coupe à ses traits d'union, puis par césure", () => {
  assert.equal(whole("Musée d'Art", 6), "Musée d&#39;Art");
  assert.equal(whole("Musée des beaux-arts", 6), 'Musée des <span class="tied">beaux-arts</span>');
  assert.equal(whole("Miln-le-Rouzic", 6), '<span class="tied-wide">Miln-le-Rouzic</span>');
  assert.equal(whole("Bugey-Valromey", 6), "Bugey-Valromey");
  assert.equal(whole("<Conservatoire>", 6), "&lt;Con\u00adser\u00adva\u00adtoire&gt;");
  assert.ok(step("Musée") < step("Musée d'archéologie"));
  assert.ok(step("Muséum") === step("Le Muséum"));
});
