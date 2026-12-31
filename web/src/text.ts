/** Textes de l'interface. On parle d'entrées déclarées, jamais de personnes ; un vide n'a pas d'explication. */
import type { Compare, Lang, Museum, Neighbour, Perimeter, Side, Year } from "./data.ts";
import { nameAt, yearOf } from "./data.ts";

const LOCALE = { fr: "fr-FR", en: "en-GB" } as const;
const NBSP = "\u00a0";
/** Espace insécable ordinaire : l'espace fine de Work Sans se voit à peine, et 41 745 se lirait d'un bloc. */
export const count = (value: number, lang: Lang): string => value.toLocaleString(LOCALE[lang]).replace(/\u202f/g, NBSP);
const decimal = (value: number, lang: Lang) => value.toLocaleString(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const percent = (value: number, lang: Lang): string => `${decimal(value, lang)}${lang === "fr" ? NBSP : ""}%`;
export const signed = (value: number, lang: Lang): string => `${value > 0 ? "+" : value < 0 ? "−" : ""}${percent(Math.abs(value), lang)}`;
export const longDate = (iso: string, lang: Lang): string =>
  new Date(iso).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, lang === "fr" ? "1er " : "1 ");
export const list = (items: (string | number)[], lang: Lang): string => new Intl.ListFormat(LOCALE[lang], { type: "conjunction" }).format(items.map(String));
/** Les noms du fichier commencent en minuscule : une majuscule en tête de cartel. */
export const capital = (name: string): string => name.charAt(0).toLocaleUpperCase("fr") + name.slice(1);

const FR = {
  title: "Musées en regard",
  subtitle: "Deux musées, les mêmes années, leurs entrées",
  free: "Entrées gratuites",
  paid: "Entrées payantes",
  empty: "Sans donnée",
  noReason: "Le fichier ne dit pas pourquoi.",
  workbookClosed: "Le classeur 2001-2016 porte le code F (fermé).",
  inconsistent: "Total incohérent avec le détail, non affiché",
  duplicate: "Deux déclarations pour cette année, non affichées",
  unit: "Des entrées, pas des visiteurs différents.",
  noEffect: "Ces chiffres ne montrent pas d'effet de la gratuité sur la fréquentation.",
  freeZero: "Aucune entrée gratuite déclarée\u00a0: nulle ou non mesurée",
  shareBreak: "La part gratuite change de plus de 50 points par rapport à l'année précédente disponible. Le fichier n'en donne pas la raison.",
  noShared: "Aucune année commune. Choisissez un autre musée.",
  disrupted: "2020 et 2021\u00a0: années marquées par les fermetures sanitaires.",
  credit: (date: string) => `Ministère de la Culture, Licence Ouverte. Fichier du ${date}.`,
  coverage: (n: number, total: number) => `${n} ${n > 1 ? "années communes" : "année commune"} sur ${total}`,
  scale: (max: string) => `Même échelle des deux côtés\u00a0: la barre la plus longue vaut ${max} entrées.`,
  entries: (n: string) => `${n} entrées`,
  split: (free: string, paid: string) => `${free} gratuites, ${paid} payantes`,
  freeShare: (share: string) => `${share} gratuites`,
  named: (name: string) => `nommé «\u00a0${name}\u00a0» dans le fichier`,
  unnamed: "sans nom dans le fichier",
  linked: (museum: string) => `Relié à ${museum}. Ses entrées y sont peut-être déjà comptées.`,
  loading: "Chargement…",
  error: "Ce musée n'a pas pu être chargé.",
  retry: "Réessayer",
  gone: (refs: string) => `Le musée ${refs} n'est pas dans le fichier.`,
  goneReplaced: (refs: string) => `Le musée ${refs} n'est pas dans le fichier. En voici un autre, comparable si possible.`,
  goneBoth: "Ces deux musées ne sont pas dans le fichier\u00a0: voici la paire de départ.",
  chooseSide: { a: "Choisir le musée de gauche", b: "Choisir le musée de droite" },
  facing: (name: string, city: string) => `En face\u00a0: ${name}, ${city}.`,
  similarTo: (city: string) => `Comparables au musée d'en face, ${city}`,
  similarRule: "Au moins un domaine en commun, et des entrées entre la moitié et le double la dernière année commune. D'abord ceux qui partagent le plus d'années, puis les plus proches en taille.",
  noSimilar: {
    no_domain: "Pas de proposition\u00a0: le catalogue ne donne aucun domaine pour le musée d'en face. Le choix reste libre ci-dessous.",
    no_usable_year: "Pas de proposition\u00a0: le musée d'en face n'a aucune année utilisable. Le choix reste libre ci-dessous.",
    no_match: "Aucun musée ne remplit les critères\u00a0: un domaine en commun, et des entrées entre la moitié et le double. Le choix reste libre ci-dessous.",
  },
  similarError: "Les musées comparables n'ont pas pu être chargés. Le choix reste libre ci-dessous.",
  allFrames: "Tous les musées",
  framesRule: "Une barre par année, la plus ancienne en haut. Chaque cadre a sa propre échelle\u00a0: les tailles ne se comparent pas d'un cadre à l'autre. Tirets\u00a0: sans donnée ou valeur non affichée.",
  found: (n: number, lang: Lang) => `${count(n, lang)} ${n > 1 ? "musées" : "musée"}.`,
  nothing: "Aucun musée trouvé. Seuls les «\u00a0Musées de France\u00a0» figurent ici.",
  moreFrames: (n: string, total: string) => `Voir la suite (${n} sur ${total})`,
  wallError: "Le mur n'a pas pu être chargé.",
  usableYears: (n: number, total: number) => `${n} ${n > 1 ? "années" : "année"} sur ${total}`,
  hungHere: "Déjà accroché ici",
  hungFacing: "Déjà accroché en face",
  isLinked: "Relié à un autre musée",
  similarLine: (years: number, year: number, total: string) => `${years} ${years > 1 ? "années communes" : "année commune"}. ${total} entrées en ${year}.`,
  allValues: "Toutes les valeurs",
  year: "Année",
  columns: ["Entrées", "Gratuites", "Payantes", "Part gratuite"],
  stale: (date: string) => `Dernière vérification réussie le ${date}.`,
  sample: "Extrait figé des fichiers, pour essai.",
  revised: "Données révisées depuis la création de ce lien.",
  broken: "Ce lien est incomplet\u00a0: voici la paire de départ.",
  copied: "Lien copié.",
  copyByHand: "Copie refusée par le navigateur. Voici le lien :",
  posterFailed: "L'image n'a pas pu être créée. Le fichier SVG et l'impression restent possibles.",
};
const EN: typeof FR = {
  title: "Museums face to face",
  subtitle: "Two museums, the same years, their admissions",
  free: "Free admissions",
  paid: "Paid admissions",
  empty: "No data",
  noReason: "The file does not say why.",
  workbookClosed: "The 2001-2016 workbook has the code F (closed).",
  inconsistent: "Total does not match its breakdown, not shown",
  duplicate: "Two entries for this year, not shown",
  unit: "Admissions, not individual visitors.",
  noEffect: "These figures do not show any effect of free entry on attendance.",
  freeZero: "No free admissions reported: none or not measured",
  shareBreak: "The free share changes by more than 50 points from the previous available year. The file does not give the reason.",
  noShared: "No shared year. Choose another museum.",
  disrupted: "2020 and 2021: years affected by pandemic closures.",
  credit: (date) => `French Ministry of Culture, Open Licence. File dated ${date}.`,
  coverage: (n, total) => `${n} shared ${n > 1 ? "years" : "year"} out of ${total}`,
  scale: (max) => `Same scale on both sides: the longest bar is ${max} admissions.`,
  entries: (n) => `${n} admissions`,
  split: (free, paid) => `${free} free, ${paid} paid`,
  freeShare: (share) => `${share} free`,
  named: (name) => `named “${name}” in the file`,
  unnamed: "no name in the file",
  linked: (museum) => `Linked to ${museum}. Its admissions may already be counted there.`,
  loading: "Loading…",
  error: "This museum could not be loaded.",
  retry: "Retry",
  gone: (refs) => `Museum ${refs} is not in the file.`,
  goneReplaced: (refs) => `Museum ${refs} is not in the file. Here is another one, similar if possible.`,
  goneBoth: "Neither museum is in the file, so here is the starting pair.",
  chooseSide: { a: "Choose the museum on the left", b: "Choose the museum on the right" },
  facing: (name, city) => `Facing: ${name}, ${city}.`,
  similarTo: (city) => `Similar to the facing museum, ${city}`,
  similarRule: "At least one domain in common, and between half and twice the admissions in the last shared year. Museums sharing the most years come first, then the closest in size.",
  noSimilar: {
    no_domain: "No suggestion: the catalogue gives no domain for the facing museum. You can still choose any museum below.",
    no_usable_year: "No suggestion: the facing museum has no usable year. You can still choose any museum below.",
    no_match: "No museum meets the criteria: one domain in common, and between half and twice the admissions. You can still choose any museum below.",
  },
  similarError: "Similar museums could not be loaded. You can still choose any museum below.",
  allFrames: "All museums",
  framesRule: "One bar per year, the oldest at the top. Each frame has its own scale: sizes cannot be compared between frames. Dashes: no data, or value not shown.",
  found: (n, lang) => `${count(n, lang)} ${n > 1 ? "museums" : "museum"}.`,
  nothing: "No museum found. Only “Musées de France” are listed.",
  moreFrames: (n, total) => `Show more (${n} of ${total})`,
  wallError: "The wall could not be loaded.",
  usableYears: (n, total) => `${n} ${n > 1 ? "years" : "year"} out of ${total}`,
  hungHere: "Already hung here",
  hungFacing: "Already hung opposite",
  isLinked: "Linked to another museum",
  similarLine: (years, year, total) => `${years} shared ${years > 1 ? "years" : "year"}. ${total} admissions in ${year}.`,
  allValues: "All values",
  year: "Year",
  columns: ["Admissions", "Free", "Paid", "Free share"],
  stale: (date) => `Last successful check on ${date}.`,
  sample: "Frozen extract of the files, for testing.",
  revised: "Data revised since this link was created.",
  broken: "This link is incomplete, so here is the starting pair.",
  copied: "Link copied.",
  copyByHand: "The browser refused to copy. Here is the link:",
  posterFailed: "The image could not be created. The SVG file and printing are still available.",
};
export const TEXT = { fr: FR, en: EN };

const place = (n: Neighbour) => `${n.name}${n.city ? ` (${n.city})` : ""}`;

/** Où se joue l'année : la ville, ou le nom si les deux musées sont dans la même ville. */
export function label(pair: Pick<Compare, "a" | "b">, side: Side, year: number): string {
  const museum = pair[side];
  return pair.a.city === pair.b.city ? capital(nameAt(museum, year).name) + (pair.a.name === pair.b.name ? ` ${museum.ref}` : "") : museum.city;
}

/** La phrase du face-à-face. */
export function sentence(pair: Compare, year: number, lang: Lang): string {
  const t = TEXT[lang];
  if (!pair.shared_years.length) return t.noShared;
  const [a, b] = (["a", "b"] as const).map((side) => ({ at: label(pair, side, year), y: yearOf(pair[side], year) })) as [{ at: string; y: Year }, { at: string; y: Year }];
  const same = pair.a.city === pair.b.city;
  const [to, of] = lang === "fr" ? [same ? " pour " : " à ", "des entrées déclarées sont gratuites"] : [same ? " for " : " in ", "of reported admissions are free"];
  const known = [a, b].filter((x) => x.y.free_share_pct !== null);
  const start = lang === "fr" ? `En ${year}, ` : `In ${year}, `;
  if (!known.length) return lang === "fr" ? `En ${year}, aucun des deux musées n'a de donnée utilisable.` : `In ${year}, neither museum has usable data.`;
  // Zéro entrée gratuite déclarée : nulle ou non mesurée, donc jamais « 0 % des entrées sont gratuites ».
  const none = (x: { y: Year }) => x.y.free === 0;
  if (known.some(none)) {
    const said = known.map((x) => none(x) ? `${lang === "fr" ? "aucune entrée gratuite n'est déclarée" : "no free admissions are reported"}${to}${x.at}` : `${percent(x.y.free_share_pct!, lang)} ${of}${to}${x.at}`).join(lang === "fr" ? " ; " : "; ");
    const missing = known.length === 2 ? null : known[0] === a ? b : a;
    return `${start}${said}.${missing ? ` ${capital(to.trim())} ${missing.at}, ${lang === "fr" ? "pas de donnée utilisable" : "no usable data"}.` : ""}`;
  }
  const first = `${start}${percent(known[0]!.y.free_share_pct!, lang)} ${of}${to}${known[0]!.at}`;
  if (known.length === 2) return `${first}, ${percent(b.y.free_share_pct!, lang)}${to}${b.at}.`;
  const other = known[0] === a ? b : a;
  return lang === "fr" ? `${first}. ${capital(to.trim())} ${other.at}, pas de donnée utilisable.` : `${first}. ${capital(to.trim())} ${other.at}, no usable data.`;
}

/** Changement de périmètre : dit s'il est prouvé ou seulement probable, et avec quelles lignes. */
export function perimeter(p: Perimeter, lang: Lang): string {
  const who = list(p.with.map(place), lang);
  const maybe = p.level === "probable";
  if (lang === "fr") {
    const w = maybe ? " probablement" : "";
    if (p.role === "linked") return { grouping: `Ses entrées sont${w} comptées avec : ${who}.`, split: `Ses entrées sont${w} de nouveau comptées à part de : ${who}.`, transfer: `Ses entrées sont${w} portées par une autre ligne : ${who}.` }[p.change];
    return { grouping: `Le périmètre compté a${w} changé : le total comprend${w} aussi ${who}.`, split: `Le périmètre compté a${w} changé : ${who} ${p.with.length > 1 ? "sont" : "est"}${w} de nouveau à part.`, transfer: `Tout le total vient${w} d'une autre ligne : ${who}.` }[p.change];
  }
  const w = maybe ? " probably" : "";
  if (p.role === "linked") return { grouping: `Its admissions are${w} counted with: ${who}.`, split: `Its admissions are${w} counted separately again from: ${who}.`, transfer: `Its admissions are${w} carried by another row: ${who}.` }[p.change];
  return { grouping: `The scope${w} changed: the total${w} also includes ${who}.`, split: `The scope${w} changed: ${who} ${p.with.length > 1 ? "are" : "is"}${w} separate again.`, transfer: `The whole total${w} comes from another row: ${who}.` }[p.change];
}

/** Ce qu'il faut savoir d'une année, dans l'ordre d'importance. */
export function yearNotes(y: Year, lang: Lang): string[] {
  const t = TEXT[lang];
  if (y.state === "inconsistent") return [`${t.inconsistent}.`];
  if (y.state === "duplicate") return [`${t.duplicate}.`];
  const found = y.state === "no_data" ? [t.noReason, ...(y.missing?.workbook === "closed" ? [t.workbookClosed] : [])] : [];
  found.push(...y.perimeter.map((p) => perimeter(p, lang)));
  if (y.notes.includes("free_zero")) found.push(`${t.freeZero}.`);
  if (y.notes.includes("share_break")) found.push(t.shareBreak);
  if (y.identical_total_with.length) found.push(lang === "fr" ? `Même total que ${list(y.identical_total_with.map(place), lang)}.` : `Same total as ${list(y.identical_total_with.map(place), lang)}.`);
  return found;
}

/** Nom du fichier quand il diffère du nom affiché. */
export function fileName(museum: Museum, year: number, lang: Lang): string {
  const shown = nameAt(museum, year);
  if (shown.in_file) return "";
  const other = museum.file_name ?? museum.names.find((n) => n.in_file)?.name;
  return other ? TEXT[lang].named(other) : TEXT[lang].unnamed;
}

/** Réserves de la paire entière, pour la page et pour l'affiche. */
export function pairNotes(pair: Compare, lang: Lang): string[] {
  const t = TEXT[lang], fr = lang === "fr";
  const found: string[] = [];
  const years = pair.a.years.map((y) => y.year);
  const last = pair.shared_years.at(-1) ?? years.at(-1)!;
  for (const side of ["a", "b"] as const) {
    const museum = pair[side];
    const who = label(pair, side, last);
    const at = (test: (y: Year) => boolean) => museum.years.filter(test).map((y) => y.year);
    const say = (list_: number[], text: string) => { if (list_.length) found.push(`${who}, ${list(list_, lang)}${fr ? NBSP : ""}: ${text}`); };
    for (const y of museum.years) for (const p of y.perimeter) { const text = perimeter(p, lang); say([y.year], text.charAt(0).toLowerCase() + text.slice(1)); }
    if (museum.linked_to) found.push(`${who}${fr ? NBSP : ""}: ${t.linked(place(museum.linked_to))}`);
    say(at((y) => y.state === "inconsistent"), `${t.inconsistent.toLowerCase()}.`);
    say(at((y) => y.state === "duplicate"), fr ? "deux déclarations la même année, non affichées." : "two entries for the same year, not shown.");
    say(at((y) => y.notes.includes("free_zero")), fr ? "aucune entrée gratuite déclarée, nulle ou non mesurée." : "no free admissions reported, none or not measured.");
    say(at((y) => y.notes.includes("share_break")), fr ? "part gratuite à plus de 50 points de l'année précédente disponible ; le fichier n'en donne pas la raison." : "free share more than 50 points from the previous available year; the file does not give the reason.");
    const names = museum.names.filter((n) => n.name !== nameAt(museum, last).name);
    for (const n of names) found.push(fr ? `De ${n.from} à ${n.to}, la ligne de ${who} désigne : ${n.name}.` : `From ${n.from} to ${n.to}, the row for ${who} is: ${n.name}.`);
    const named = fileName(museum, last, lang);
    if (named) found.push(`${capital(nameAt(museum, last).name)}${fr ? NBSP : ""}: ${named}.`);
  }
  if (pair.identical_total_years.length) found.push(fr ? `Totaux identiques en ${list(pair.identical_total_years, lang)} : ne pas les additionner.` : `Identical totals in ${list(pair.identical_total_years, lang)}: do not add them up.`);
  if (pair.comparability && !pair.comparability.similar_size) found.push(fr ? `Tailles très différentes : rapport de 1 à ${decimal(pair.comparability.size_ratio, lang)} en ${pair.comparability.year}.` : `Very different sizes: a ratio of 1 to ${decimal(pair.comparability.size_ratio, lang)} in ${pair.comparability.year}.`);
  if (pair.warnings.includes("no_shared_domain")) found.push(fr ? "Aucun domaine en commun." : "No domain in common.");
  return found;
}

/** Évolution sur les années communes. Un périmètre changé retire son sens au pourcentage : le dire avec lui. */
export function evolution(pair: Compare, lang: Lang): string {
  const e = pair.evolution;
  if (!e) return "";
  const fr = lang === "fr", same = pair.a.city === pair.b.city;
  const one = (side: Side) => `${signed(e[side].total_change_pct, lang)}${fr ? (same ? " pour " : " à ") : same ? " for " : " in "}${label(pair, side, e.to)}${e[side].perimeter_changed ? (fr ? " (périmètre changé ou probablement changé : ce n'est pas une évolution de la fréquentation)" : " (scope changed or probably changed: this is not a change in attendance)") : ""}`;
  return fr ? `De ${e.from} à ${e.to}, entrées déclarées : ${one("a")}, ${one("b")}.` : `From ${e.from} to ${e.to}, reported admissions: ${one("a")}, ${one("b")}.`;
}
