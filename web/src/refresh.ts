/** Page de méthode : constats et dates du dernier import. Sans réponse, le texte écrit au build reste. */
import { get } from "./api.ts";
import type { Lang, Meta } from "./data.ts";
import { method } from "./method.ts";
import { longDate, TEXT } from "./text.ts";

const lang = document.documentElement.lang as Lang, t = TEXT[lang];
try {
  const meta = await get<Meta>("meta");
  document.getElementById("methode")!.innerHTML = method(meta, lang);
  document.getElementById("etat")!.textContent = [meta.stale ? t.stale(longDate(meta.checked_at, lang)) : "", meta.sample ? t.sample : ""].filter(Boolean).join(" ");
} catch { /* Le texte du build reste, avec ses dates. */ }
