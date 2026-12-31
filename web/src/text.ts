/** Textes de l'interface. On parle d'entrées déclarées, jamais de personnes ; un vide n'a pas d'explication. */
import type { Change, Compare, Lang, Museum, Neighbour, Perimeter, Side, Year } from "./data.ts";
import { nameAt, yearOf } from "./data.ts";

const LOCALE = { fr: "fr-FR", en: "en-GB" } as const;
const NBSP = "\u00a0";
/** Espace insécable ordinaire : l'espace fine de Work Sans se voit à peine, et 41 745 se lirait d'un bloc. */
export const count = (value: number, lang: Lang): string => value.toLocaleString(LOCALE[lang]).replace(/\u202f/g, NBSP);
const decimal = (value: number, lang: Lang) => value.toLocaleString(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const percent = (value: number, lang: Lang): string => `${decimal(value, lang)}${lang === "fr" ? NBSP : ""}%`;
export const signed = (value: number, lang: Lang): string => `${value > 0 ? "+" : value < 0 ? "−" : ""}${percent(Math.abs(value), lang)}`;
/** Sans date connue, rien : jamais « 1970 ». */
export const longDate = (iso: string | null, lang: Lang): string => iso === null ? "" :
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
  noReason: "Ces chiffres ne disent pas pourquoi.",
  workbook: { closed: "Le classeur 2001-2016 porte le code F (fermé).", not_communicated: "Le classeur 2001-2016 porte le code NC (non communiqué)." } as Record<string, string>,
  workbookTotal: (n: string) => `Le classeur 2001-2016 du ministère indique ${n} entrées pour cette année. Ce nombre n'entre dans aucun calcul.`,
  gap: "Écart très fort entre ces deux années. Ces chiffres ne disent pas pourquoi.",
  tiny: `moins de 0,1${NBSP}%`,
  inconsistent: "Total incohérent avec le détail, non affiché",
  duplicate: "Deux déclarations pour cette année, non affichées",
  unit: "Des entrées, pas des visiteurs différents.",
  noEffect: "Ces chiffres ne permettent pas de mesurer un effet de la gratuité sur la fréquentation.",
  freeZero: "Aucune entrée gratuite déclarée\u00a0: nulle ou non mesurée",
  shareBreak: "La part gratuite change de plus de 50 points par rapport à l'année précédente disponible. Ces chiffres ne disent pas pourquoi.",
  noShared: "Aucune année commune. Choisissez un autre musée.",
  disrupted: "2020 et 2021\u00a0: années marquées par les fermetures sanitaires.",
  credit: (date: string) => `Ministère de la Culture, Licence Ouverte.${date && ` Fichier du ${date}.`}`,
  coverage: (n: number, total: number) => `${n} ${n > 1 ? "années communes" : "année commune"} sur ${total}`,
  scale: (max: string) => `Même échelle des deux côtés\u00a0: la barre la plus longue vaut ${max} entrées.`,
  entries: (n: string) => `${n} entrées`,
  split: (free: string, paid: string) => `${free} gratuites, ${paid} payantes`,
  freeShare: (share: string) => `${share} gratuites`,
  none: "aucune déclarée",
  noneFree: "aucune gratuite déclarée",
  onlyPaid: (paid: string) => `${paid} payantes`,
  freeNone: "gratuites\u00a0: aucune déclarée",
  named: (name: string) => `nommé «\u00a0${name}\u00a0» dans le fichier`,
  unnamed: "sans nom dans le fichier",
  linked: (museum: string) => `Relié à ${museum}. Ses entrées y sont peut-être déjà comptées.`,
  loading: "Chargement…",
  loadingPair: "Chargement des deux musées demandés…",
  error: "Ce musée n'a pas pu être chargé.",
  retry: "Réessayer",
  gone: (refs: string) => `Le musée ${refs} n'est pas dans le fichier.`,
  goneReplaced: (refs: string) => `Le musée ${refs} n'est pas dans le fichier. En voici un autre, comparable si possible.`,
  goneBoth: "Ces deux musées ne sont pas dans le fichier\u00a0: voici la paire de départ.",
  chooseSide: { a: "Choisir le musée de gauche", b: "Choisir le musée de droite" },
  facing: (name: string, city: string) => `En face\u00a0: ${name}, ${city}.`,
  similarTo: (name: string) => `Comparables au musée d'en face, ${name}`,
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
  same: "Ce lien donne deux fois le même musée. Il en faut deux différents\u00a0: voici la paire de départ.",
  copied: "Lien copié.",
  copyByHand: "Copie refusée par le navigateur. Voici le lien :",
  posterFailed: "L'affiche n'a pas pu être créée. Vérifiez la connexion, puis réessayez.",
  pngFailed: "L'image PNG n'a pas pu être créée. Le fichier SVG et l'impression restent possibles.",
};
const EN: typeof FR = {
  title: "Museums face to face",
  subtitle: "Two museums, the same years, their admissions",
  free: "Free admissions",
  paid: "Paid admissions",
  empty: "No data",
  noReason: "These figures do not say why.",
  workbook: { closed: "The 2001-2016 workbook has the code F (closed).", not_communicated: "The 2001-2016 workbook has the code NC (not communicated)." },
  workbookTotal: (n) => `The ministry's 2001-2016 workbook gives ${n} admissions for this year. This number is not used in any calculation.`,
  gap: "Very large difference between these two years. These figures do not say why.",
  tiny: "under 0.1%",
  inconsistent: "Total does not match its breakdown, not shown",
  duplicate: "Two entries for this year, not shown",
  unit: "Admissions, not individual visitors.",
  noEffect: "These figures cannot be used to measure an effect of free entry on attendance.",
  freeZero: "No free admissions reported: none or not measured",
  shareBreak: "The free share changes by more than 50 points from the previous available year. These figures do not say why.",
  noShared: "No shared year. Choose another museum.",
  disrupted: "2020 and 2021: years affected by pandemic closures.",
  credit: (date) => `French Ministry of Culture, Open Licence.${date && ` File dated ${date}.`}`,
  coverage: (n, total) => `${n} shared ${n > 1 ? "years" : "year"} out of ${total}`,
  scale: (max) => `Same scale on both sides: the longest bar is ${max} admissions.`,
  entries: (n) => `${n} admissions`,
  split: (free, paid) => `${free} free, ${paid} paid`,
  freeShare: (share) => `${share} free`,
  none: "none reported",
  noneFree: "none reported as free",
  onlyPaid: (paid) => `${paid} paid`,
  freeNone: "free: none reported",
  named: (name) => `named “${name}” in the file`,
  unnamed: "no name in the file",
  linked: (museum) => `Linked to ${museum}. Its admissions may already be counted there.`,
  loading: "Loading…",
  loadingPair: "Loading the two museums requested…",
  error: "This museum could not be loaded.",
  retry: "Retry",
  gone: (refs) => `Museum ${refs} is not in the file.`,
  goneReplaced: (refs) => `Museum ${refs} is not in the file. Here is another one, similar if possible.`,
  goneBoth: "Neither museum is in the file, so here is the starting pair.",
  chooseSide: { a: "Choose the museum on the left", b: "Choose the museum on the right" },
  facing: (name, city) => `Facing: ${name}, ${city}.`,
  similarTo: (name) => `Similar to the facing museum, ${name}`,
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
  same: "This link gives the same museum twice. Two different museums are needed, so here is the starting pair.",
  copied: "Link copied.",
  copyByHand: "The browser refused to copy. Here is the link:",
  posterFailed: "The poster could not be created. Check your connection, then retry.",
  pngFailed: "The PNG image could not be created. The SVG file and printing are still available.",
};
export const TEXT = { fr: FR, en: EN };

/** Un autre musée cité. S'il porte le nom de celui dont on parle (« self »), sa référence les distingue. */
const place = (n: Neighbour, self = "") => {
  if (n.name === null) return n.ref;
  const where = [n.city, n.name.toLowerCase() === self.toLowerCase() && n.ref].filter(Boolean).join(", ");
  return `${capital(n.name)}${where ? ` (${where})` : ""}`;
};

/** Zéro entrée gratuite : nulle ou non mesurée, donc ni « 0 » ni « 0,0 % ». Quelques entrées gratuites sur beaucoup : « moins de 0,1 % ». Le CSV garde les valeurs.
 * « 100 % » seulement si aucune entrée n'est payante : une part arrondie garde sa décimale. */
export const share = (y: Year, lang: Lang): string => y.free === 0 ? TEXT[lang].none : y.free_share_pct === 0 ? TEXT[lang].tiny : y.paid === 0 ? `100${lang === "fr" ? NBSP : ""}%` : percent(y.free_share_pct!, lang);

/** À côté d'un total, sans en-tête de colonne : « 78 000 aucune déclarée » ne dirait pas de quoi. */
export const besideTotal = (y: Year, lang: Lang): string => y.free === 0 ? TEXT[lang].noneFree : share(y, lang);
export const freeCount = (y: Year, lang: Lang): string => y.free === 0 ? TEXT[lang].none : count(y.free!, lang);
export const freeShare = (y: Year, lang: Lang): string => y.free === 0 ? TEXT[lang].freeNone : TEXT[lang].freeShare(share(y, lang));
export const split = (y: Year, lang: Lang): string => y.free === 0 ? TEXT[lang].onlyPaid(count(y.paid!, lang)) : TEXT[lang].split(count(y.free!, lang), count(y.paid!, lang));

/** Le musée, jamais sa ville seule : un chiffre donné « à Paris » se lirait comme celui de tout Paris.
 * Deux noms pareils se distinguent par la ville, ou par la référence dans la même ville. */
export function label(pair: Pick<Compare, "a" | "b">, side: Side, year: number): string {
  const [name, other] = [pair[side], pair[side === "a" ? "b" : "a"]].map((museum) => capital(nameAt(museum, year).name)) as [string, string];
  if (name.toLowerCase() !== other.toLowerCase()) return name;
  return `${name} (${pair.a.city === pair.b.city ? pair[side].ref : pair[side].city})`;
}

/** Le chiffre d'un musée. « short » ne garde que la part, quand la phrase vient de dire de quoi. */
function claim(y: Year, lang: Lang, short = false): string {
  const fr = lang === "fr";
  if (y.free_share_pct === null) return fr ? "pas de donnée utilisable" : "no usable data";
  if (y.free === 0) return fr ? "aucune entrée gratuite déclarée" : "no free admissions reported";
  return share(y, lang) + (short ? "" : fr ? " d'entrées gratuites" : " free admissions");
}
export const claimIn = (y: Year, lang: Lang): string => capital(`${claim(y, lang)} ${lang === "fr" ? "en" : "in"}${NBSP}${y.year}`);

/** La phrase du face-à-face : chaque musée, puis son chiffre. L'année n'est dite qu'une fois. */
export function sentence(pair: Compare, year: number, lang: Lang): string {
  const fr = lang === "fr";
  if (!pair.shared_years.length) return TEXT[lang].noShared;
  const [a, b] = [yearOf(pair.a, year), yearOf(pair.b, year)];
  if (a.free_share_pct === null && b.free_share_pct === null) return fr ? `En ${year}, aucun des deux musées n'a de donnée utilisable.` : `In ${year}, neither museum has usable data.`;
  return `${label(pair, "a", year)}, ${claim(a, lang)} ${fr ? "en" : "in"}${NBSP}${year}. ${label(pair, "b", year)}, ${claim(b, lang, Boolean(a.free))}.`;
}

/** Changement de périmètre : dit s'il est prouvé ou seulement probable, et avec quelles lignes. */
export function perimeter(p: Perimeter, lang: Lang, self = ""): string {
  const who = list(p.with.map((n) => place(n, self)), lang);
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

/** Le musée au même total, par son nom ; par sa référence si son nom n'a pas pu être lu. */
const sameTotal = (refs: string[], others: Neighbour[], lang: Lang, self: string): string => {
  const who = list(refs.map((ref) => { const other = others.find((o) => o.ref === ref); return other ? place(other, self) : ref; }), lang);
  return lang === "fr" ? `même total que ${who}.` : `same total as ${who}.`;
};

/** Ce qu'il faut savoir d'une année, dans l'ordre d'importance. */
export function yearNotes(y: Year, lang: Lang, self = "", others: Neighbour[] = []): string[] {
  const t = TEXT[lang];
  if (y.state === "inconsistent") return [`${t.inconsistent}.`];
  if (y.state === "duplicate") return [`${t.duplicate}.`];
  const found = y.state === "no_data" ? [t.noReason, ...[t.workbook[y.missing?.workbook ?? ""] ?? []].flat()] : [];
  if (y.missing?.workbook_total) found.push(t.workbookTotal(count(y.missing.workbook_total, lang)));
  found.push(...y.perimeter.map((p) => perimeter(p, lang, self)));
  if (y.notes.includes("free_zero")) found.push(`${t.freeZero}.`);
  if (y.notes.includes("share_break")) found.push(t.shareBreak);
  if (y.identical_total_with.length) found.push(capital(sameTotal(y.identical_total_with, others, lang, self)));
  return found;
}

/** Nom du fichier quand il diffère du nom affiché. */
export function fileName(museum: Museum, year: number, lang: Lang): string {
  const shown = nameAt(museum, year);
  if (shown.in_file) return "";
  const other = museum.file_name ?? museum.names.find((n) => n.in_file)?.name;
  return other ? TEXT[lang].named(capital(other)) : TEXT[lang].unnamed;
}

/** Réserves de la paire entière, pour la page et pour l'affiche : celles des deux musées, puis celles de chacun. */
export interface Notes { both: string[]; museums: { side: Side; name: string; notes: string[] }[] }
export function pairNotes(pair: Compare, lang: Lang): Notes {
  const t = TEXT[lang], fr = lang === "fr", colon = fr ? `${NBSP}: ` : ": ";
  const years = pair.a.years.map((y) => y.year);
  const last = pair.shared_years.at(-1) ?? years.at(-1)!;
  const museums = (["a", "b"] as const).map((side) => {
    const museum = pair[side], notes: string[] = [];
    const at = (test: (y: Year) => boolean) => museum.years.filter(test).map((y) => y.year);
    const say = (when: number[], text: string) => { if (when.length) notes.push(`${list(when, lang)}${colon}${text}`); };
    for (const y of museum.years) for (const p of y.perimeter) { const text = perimeter(p, lang, nameAt(museum, y.year).name); say([y.year], text.charAt(0).toLowerCase() + text.slice(1)); }
    // Le musée d'en face est déjà dit pour la paire.
    const facing = pair[side === "a" ? "b" : "a"].ref;
    for (const ref of new Set(museum.years.flatMap((y) => y.identical_total_with))) if (ref !== facing) say(at((y) => y.identical_total_with.includes(ref)), sameTotal([ref], pair.others ?? [], lang, nameAt(museum, last).name));
    if (museum.linked_to) notes.push(t.linked(place(museum.linked_to, nameAt(museum, last).name)));
    say(at((y) => y.state === "inconsistent"), `${t.inconsistent.toLowerCase()}.`);
    say(at((y) => y.state === "duplicate"), fr ? "deux déclarations la même année, non affichées." : "two entries for the same year, not shown.");
    say(at((y) => y.notes.includes("free_zero")), fr ? "aucune entrée gratuite déclarée, nulle ou non mesurée." : "no free admissions reported, none or not measured.");
    say(at((y) => y.notes.includes("share_break")), fr ? "part gratuite à plus de 50 points de l'année précédente disponible. Ces chiffres ne disent pas pourquoi." : "free share more than 50 points from the previous available year. These figures do not say why.");
    for (const n of museum.names.filter((n) => n.name !== nameAt(museum, last).name)) notes.push(fr ? `De ${n.from} à ${n.to}, la ligne désigne${colon}${capital(n.name)}.` : `From ${n.from} to ${n.to}, the row is: ${capital(n.name)}.`);
    const named = fileName(museum, last, lang);
    if (named) notes.push(`${capital(named)}.`);
    return { side, name: label(pair, side, last), notes };
  });
  const both: string[] = [];
  if (pair.identical_total_years.length) both.push(fr ? `Totaux identiques en ${list(pair.identical_total_years, lang)}${colon}ne pas les additionner.` : `Identical totals in ${list(pair.identical_total_years, lang)}: do not add them up.`);
  if (pair.comparability && !pair.comparability.similar_size) both.push(fr ? `Tailles très différentes${colon}rapport de 1 à ${decimal(pair.comparability.size_ratio, lang)} en ${pair.comparability.year}.` : `Very different sizes: a ratio of 1 to ${decimal(pair.comparability.size_ratio, lang)} in ${pair.comparability.year}.`);
  if (pair.warnings.includes("no_shared_domain")) both.push(fr ? "Aucun domaine en commun." : "No domain in common.");
  return { both, museums: museums.filter((m) => m.notes.length) };
}

/** Entrées multipliées ou divisées par trois ou plus : un pourcentage ne dirait plus rien, les deux nombres si. */
export const WIDE = 3;
const wide = (c: Change) => c.total_to >= WIDE * c.total_from || WIDE * c.total_to <= c.total_from;
type Span = NonNullable<Compare["evolution"]>;
/** Un périmètre changé retire son sens à l'évolution : le dire avec elle. */
const changed = (e: Span, side: Side, lang: Lang) => {
  const c = e[side], fr = lang === "fr", at = fr ? `en${NBSP}` : `in${NBSP}`;
  return (wide(c) ? `${TEXT[lang].entries(count(c.total_from, lang))} ${at}${e.from}, ${count(c.total_to, lang)} ${at}${e.to}` : signed(c.total_change_pct, lang))
    + (c.perimeter_changed ? (fr ? " (périmètre changé ou probablement changé, ce n'est pas une évolution de la fréquentation)" : " (scope changed or probably changed, this is not a change in attendance)") : "");
};
/** Écart très fort : ni raison, ni code du classeur, qui se lirait ici comme une explication. Le changement de périmètre est déjà dit. */
const gap = (pair: Compare, side: Side, lang: Lang): string => {
  const change = pair.evolution![side];
  return wide(change) && !change.perimeter_changed ? TEXT[lang].gap : "";
};
const span = (e: Span, lang: Lang) => lang === "fr" ? `Entrées déclarées de ${e.from} à ${e.to}${NBSP}: ` : `Reported admissions from ${e.from} to ${e.to}: `;
/** Évolution sur les années communes, pour les deux musées. */
export function evolution(pair: Compare, lang: Lang): string {
  const e = pair.evolution;
  if (!e) return "";
  const nbsp = lang === "fr" ? NBSP : "", [a, b] = [gap(pair, "a", lang), gap(pair, "b", lang)];
  // Le même écart des deux côtés se dit une fois, sans nom.
  const gaps = a === b ? [a] : ([["a", a], ["b", b]] as const).map(([side, text]) => text && `${label(pair, side, e.to)}${nbsp}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`);
  return [`${span(e, lang)}${label(pair, "a", e.to)}, ${changed(e, "a", lang)}${nbsp}; ${label(pair, "b", e.to)}, ${changed(e, "b", lang)}.`, ...gaps].filter(Boolean).join(" ");
}
export const evolutionOf = (pair: Compare, side: Side, lang: Lang): string =>
  pair.evolution ? [`${span(pair.evolution, lang)}${changed(pair.evolution, side, lang)}.`, gap(pair, side, lang)].filter(Boolean).join(" ") : "";
