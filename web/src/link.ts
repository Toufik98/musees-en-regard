/** Lien partagé : ?a=2903901&b=5603401&y=2024&snap=<empreinte des deux musées>. */
export interface Shared { a: string; b: string; year: number | null; revision: string | null }

/** Le lien donné par l'API, avec l'année choisie à l'écran. */
export function withYear(link: string, year: number | null): string {
  const values = new URLSearchParams(link);
  if (year !== null && values.has("y")) values.set("y", String(year));
  return `?${values}`;
}
/** null sans paramètre ; "broken" si le lien est incomplet ou altéré. */
export function decode(search: string): Shared | "broken" | null {
  const values = new URLSearchParams(search);
  if (!values.has("a") && !values.has("b")) return null;
  const [a, b, y, snap] = ["a", "b", "y", "snap"].map((key) => values.get(key));
  const ref = /^[0-9][0-9AB]\d{4,5}$/;
  if (!a || !b || !ref.test(a) || !ref.test(b) || (y != null && !/^20\d\d$/.test(y)) || (snap != null && !/^[0-9a-f]{6,64}$/.test(snap))) return "broken";
  return { a, b, year: y ? Number(y) : null, revision: snap ?? null };
}
