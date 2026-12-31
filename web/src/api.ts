/** Accès à l'API, à côté de la page : aucune autre adresse n'est appelée. */
export const ROOT = new URL("../", import.meta.url);
export const API = new URL("api/v1/", ROOT);

export class Refused extends Error {
  detail: { code?: string; unknown?: string[] };
  constructor(detail: Refused["detail"]) { super(detail.code); this.detail = detail; }
}
export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const limit = AbortSignal.timeout(20_000);
  const response = await fetch(new URL(path, API), { signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (response.ok) return await response.json() as T;
  throw new Refused((await response.json().catch(() => ({})) as { detail?: Refused["detail"] }).detail ?? {});
}
