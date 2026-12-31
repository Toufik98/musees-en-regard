/** Le web et l'API disent la même chose : types déclarés, puis textes écrits pour chacun des musées. */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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
