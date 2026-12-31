/** La vraie réponse de l'API pour Concarneau et Carnac, et de quoi en modifier une année. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Compare, Meta, Side, Year } from "../src/data.ts";

const read = (name: string) => readFileSync(join(import.meta.dirname, "../reference", `${name}.json`), "utf8");
export const pair = (): Compare => JSON.parse(read("compare"));
export const meta = (): Meta => JSON.parse(read("meta"));
export function change(p: Compare, side: Side, year: number, values: Partial<Year>): Compare {
  Object.assign(p[side].years.find((y) => y.year === year)!, values);
  return p;
}
export const EMPTY: Partial<Year> = { state: "no_data", total: null, free: null, paid: null, free_share_pct: null, missing: { reason: "empty", workbook: null, workbook_total: null } };
