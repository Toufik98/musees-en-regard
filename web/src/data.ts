/** Réponses de l'API, comparées à son schéma par e2e/contrat.spec.ts. Hors de l'état « usable », les valeurs sont null : jamais 0. */
export type Lang = "fr" | "en";
export type Side = "a" | "b";
export interface Neighbour { ref: string; name: string | null; city: string | null }
export interface Perimeter { level: "proven" | "probable"; change: "grouping" | "split" | "transfer"; role: "main" | "linked"; with: Neighbour[] }
export interface Year {
  year: number;
  state: "usable" | "no_data" | "inconsistent" | "duplicate";
  total: number | null;
  free: number | null;
  paid: number | null;
  free_share_pct: number | null;
  share_change_pts: number | null;
  /** workbook_total : nombre du classeur 2001-2016, à citer seul, jamais dans un calcul. null si ces entrées sont sur une autre ligne. */
  missing: { reason: string; workbook: string | null; workbook_total: number | null } | null;
  notes: ("free_zero" | "share_break" | "perimeter" | "identical_total")[];
  perimeter: Perimeter[];
  /** Des références : les noms viennent de « others ». */
  identical_total_with: string[];
}
export interface Museum {
  ref: string;
  name: string;
  file_name: string | null;
  names: { from: number; to: number; name: string; in_file: boolean }[];
  show_ref: boolean;
  city: string;
  region: string | null;
  domains: string[];
  linked_to: Neighbour | null;
  attached: string[];
  usable_years: number;
  years: Year[];
}
export interface Change { total_from: number; total_to: number; total_change_pct: number; free_share_from_pct: number; free_share_to_pct: number; free_share_change_pts: number; perimeter_changed: boolean }
export interface Compare {
  a: Museum;
  b: Museum;
  shared_years: number[];
  coverage: { shared: number; total: number };
  evolution: { from: number; to: number; a: Change; b: Change } | null;
  comparability: { year: number; size_ratio: number; similar_size: boolean; shared_domains: string[] } | null;
  identical_total_years: number[];
  warnings: ("no_shared_year" | "linked" | "identical_totals" | "different_size" | "no_shared_domain" | "perimeter")[];
  revision: string;
  /** Ajouté par la page : les musées cités par leur seule référence. */
  others?: Neighbour[];
  poster: { period: { from: number; to: number } | null; coverage: { shared: number; total: number }; file_date: string | null; checked_at: string; attribution: string; link: string };
}
export interface Card {
  ref: string;
  name: string;
  file_name: string | null;
  show_ref: boolean;
  city: string;
  region: string | null;
  domains: string[];
  linked: boolean;
  usable_years: number;
  states: Year["state"][];
  totals: (number | null)[];
  free: (number | null)[];
}
export interface Page { total: number; years: number[]; museums: Card[] }
export interface Meta {
  checked_at: string;
  stale: boolean;
  sample: boolean;
  files: Record<string, { published_at: string | null; page: string }>;
  years: number[];
  museums: number;
  complete_museums: number;
  findings: {
    since_2019: { from: number; to: number; museums: number; lower: number; lower_pct: number; median_change_pct: number } | null;
    free_share: { year: number; museums: number; entries_pct: number; median_museum_pct: number }[];
    size: { year: number; museums: number; median_entries: number } | null;
  };
  regions: { name: string; museums: number }[];
  domains: { name: string; museums: number }[];
  domain_corrections: { from: string; to: string }[];
  groupings: { proven: number; probable: number; checked_through: number };
  rules: { share_break_pts: number; size_ratio_max: number; disrupted_years: number[] };
}

/** Un musée peut changer de nom au fil des ans : celui de l'année affichée. */
export const nameAt = (museum: Museum, year: number): { name: string; in_file: boolean } =>
  museum.names.find((n) => n.from <= year && year <= n.to) ?? { name: museum.name, in_file: museum.file_name === null };
export const yearOf = (museum: Museum, year: number): Year => museum.years.find((y) => y.year === year)!;
/** Même échelle des deux côtés : la plus grande barre des deux musées. */
export const longest = ({ a, b }: Pick<Compare, "a" | "b">): number => Math.max(1, ...[...a.years, ...b.years].map((y) => y.total ?? 0));
