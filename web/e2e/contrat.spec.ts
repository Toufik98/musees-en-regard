/** Le web et l'API disent la même chose : types déclarés, puis textes écrits pour chacun des musées. */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";
import type { Compare, Lang } from "../src/data.ts";
import { posterText } from "../src/poster.ts";
import * as view from "../src/view.ts";

interface Schema { $ref?: string; type?: string; const?: unknown; enum?: unknown[]; anyOf?: Schema[]; items?: Schema; additionalProperties?: Schema | boolean; properties?: Record<string, Schema>; required?: string[] }
/** Un schéma OpenAPI écrit en TypeScript, assez pour les réponses de cette API. Un cas imprévu devient « unknown », donc une erreur. */
function type(s: Schema): string {
  if (s.$ref) return s.$ref.split("/").at(-1)!;
  if (s.anyOf) return `(${s.anyOf.map(type).join(" | ")})`;
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return `(${s.enum.map((v) => JSON.stringify(v)).join(" | ")})`;
  if (s.type === "array") return `${type(s.items ?? {})}[]`;
  if (s.properties) return `{ ${Object.entries(s.properties).map(([name, p]) => `${JSON.stringify(name)}${s.required?.includes(name) ? "" : "?"}: ${type(p)}`).join("; ")} }`;
  if (typeof s.additionalProperties === "object") return `Record<string, ${type(s.additionalProperties)}>`;
  return { integer: "number", number: "number", string: "string", boolean: "boolean", null: "null" }[s.type ?? ""] ?? "unknown";
}

test("les types du web acceptent tout ce que le schéma de l'API permet", async ({ request }) => {
  const api = await (await request.get("api/openapi.json")).json();
  const folder = test.info().outputPath("types"), web = join(import.meta.dirname, "..");
  mkdirSync(folder, { recursive: true });
  const pairs = [["Comparison", "Compare", "data"], ["Museum", "Museum", "data"], ["Meta", "Meta", "data"], ["Wall", "Page", "data"], ["Similar", "Similar", "view"]] as const;
  writeFileSync(join(folder, "api.ts"), [
    ...pairs.map(([, name, file]) => `import type { ${name} as Web${name} } from "${relative(folder, join(web, "src", `${file}.ts`))}";`),
    "export type Fits<Api extends Web, Web> = Api;",
    ...Object.entries(api.components.schemas as Record<string, Schema>).map(([name, s]) => `export type ${name} = ${type(s)};`),
    ...pairs.map(([name, ours]) => `export type Check${name} = Fits<${name}, Web${ours}>;`),
  ].join("\n"));
  writeFileSync(join(folder, "tsconfig.json"), JSON.stringify({ extends: relative(folder, join(web, "tsconfig.json")), compilerOptions: { types: [] }, include: ["api.ts"] }));
  let said = "";
  try { execFileSync(join(web, "node_modules/.bin/tsc"), ["-p", folder], { encoding: "utf8" }); } catch (error) { said = (error as { stdout: string }).stdout; }
  expect(said).toBe("");
});

// Une police qui tarde laisse la place à celle du téléphone. Gelasio a les largeurs de Georgia, celle de l'iPhone, plus large que Bodoni.
for (const [font, file, paths] of [["Bodoni Moda", null, ["", "en/"]], ["une police large comme Georgia", "gelasio-latin-700-normal.woff2", [""]]] as const) test(`aucun nom de musée coupé sans trait d'union à 320, 360 et 390 px avec ${font}, ni dans les cadres, ni dans la liste`, async ({ page }) => {
  test.setTimeout(180_000);
  // La page attend ici sa police : la mesure ne dépend pas de la vitesse de la machine.
  await page.route("**/style.css", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll("font-display: optional", "font-display: block") });
  });
  if (file) await page.route("**/bodoni-moda-*.woff2", (route) => route.fulfill({ body: readFileSync(join(import.meta.dirname, "polices", file)), contentType: "font/woff2" }));
  for (const path of paths) {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(path);
    await expect(page).toHaveURL(/snap=/);
    await page.locator("[data-change=b]").click();
    await expect(page.locator("#cadres button")).toHaveCount(60);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const found = await page.evaluate(async (lang) => {
        const root = new URL(document.querySelector<HTMLLinkElement>("link[rel=stylesheet]")!.href.replace(/style\.css.*/, ""));
        const { cartel, frame, similar } = await import(`${root}app/view.js`) as typeof view;
        const cards: { ref: string; name: string; city: string; file_name: string | null; names?: unknown[] }[] = [];
        for (let total = 1; cards.length < total; ) {
          const answer = await (await fetch(`${root}api/v1/museums?limit=100&offset=${cards.length}`)).json();
          total = answer.total;
          cards.push(...answer.museums);
        }
        /** Mots coupés ailleurs qu'à un trait d'union ou à une césure, ou qui sortent de leur boîte. */
        const range = document.createRange();
        const broken = (box: Element) => {
          const out: string[] = [], edge = box.getBoundingClientRect(), walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          let before = " ", top = 0;
          for (let node; (node = walk.nextNode()); ) for (let i = 0; i < node.textContent!.length; i++) {
            const letter = node.textContent![i]!;
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            // Après une césure, le navigateur rend aussi un bord vide sur la ligne d'avant : la lettre est le dernier rectangle.
            const at = [...range.getClientRects()].at(-1);
            if (/[\s\u00ad]/.test(letter) || !at?.width) { before = letter; continue; }
            if ((!/[-\u00ad\s]/.test(before) && at.top - top > 4) || at.right > edge.right + 0.5 || at.left < edge.left - 0.5) { out.push(box.textContent!); return out; }
            [before, top] = [letter, at.top];
          }
          return out;
        };
        const wrong: string[] = [], wall = document.querySelector<HTMLDialogElement>("dialog.wall")!;
        const [a, b] = ["cartel-a", "cartel-b"].map((id) => document.getElementById(id)!) as [HTMLElement, HTMLElement];
        const museum = (c: typeof cards[number]) => ({ ...c, names: [{ from: 2014, to: 2024, name: c.name, in_file: true }], domains: [] }) as never;
        wall.close();
        cards.forEach((card, i) => {
          a.innerHTML = cartel(museum(card), 2024, lang);
          b.innerHTML = cartel(museum(cards[cards.length - 1 - i]!), 2024, lang);
          for (const box of [a, b]) {
            for (const part of box.querySelectorAll("h2, .city, .file")) wrong.push(...broken(part));
            if (parseFloat(getComputedStyle(box.querySelector("h2")!).fontSize) < 16) wrong.push(`trop petit : ${card.name}`);
          }
          const [left, right] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
          if (left.top !== right.top || left.bottom !== right.bottom || Math.abs(left.width - right.width) > 0.5) wrong.push(`cadres décalés : ${card.name}`);
        });
        wall.showModal();
        const list = document.querySelector("#cadres")!, near = document.querySelector("#comparables")!;
        for (const card of cards) {
          list.innerHTML = `<li>${frame(card as never, [], "a", null, lang)}</li><li></li>`;
          near.innerHTML = `${similar({ ...card, shared_domains: [], total: 1, shared_years: 1, last_shared_year: 2024 } as never, lang)}<li></li>`;
          for (const part of [...list.querySelectorAll(".who, .where, .what"), ...near.querySelectorAll(".who, .where")]) wrong.push(...broken(part));
        }
        return { count: cards.length, wrong: [...new Set(wrong)] };
      }, (path ? "en" : "fr") as Lang);
      expect(found, `${path || "fr"} ${width} px`).toEqual({ count: 1246, wrong: [] });
    }
  }
});

test("chacun des musées s'écrit, à toutes les années et dans les deux langues", async ({ request }) => {
  test.setTimeout(180_000);
  const refs: string[] = [];
  for (let offset = 0, total = 1; offset < total; offset = refs.length) {
    const page = await (await request.get(`api/v1/museums?limit=100&offset=${offset}`)).json();
    total = page.total;
    refs.push(...page.museums.map((m: { ref: string }) => m.ref));
  }
  expect(refs).toHaveLength(1246);
  const wrong: string[] = [];
  const read = async (a: string, b: string) => {
    const pair = await (await request.get(`api/v1/compare?a=${a}&b=${b}`)).json() as Compare;
    for (const lang of ["fr", "en"] as Lang[]) try {
      const said = [view.rows(pair, 2024, lang), view.table(pair, lang)];
      for (const { year } of lang === "fr" ? pair.a.years : pair.a.years.slice(-1)) said.push(...Object.values(view.page(pair, year, lang)));
      if (pair.shared_years.length) said.push(...posterText(pair, { lang, address: "", sample: false }));
      if (/undefined|NaN|\bnull\b|\[object/.test(said.join(" "))) wrong.push(`${a} ${b} ${lang} : valeur absente écrite`);
    } catch (error) { wrong.push(`${a} ${b} ${lang} : ${error}`); }
  };
  for (let i = 0; i < refs.length; i += 2) await read(refs[i]!, refs[i + 1] ?? refs[0]!);
  expect(wrong).toEqual([]);
});
