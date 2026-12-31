/** Page de méthode. Les constats suivent chaque import : le build écrit les derniers connus, refresh.ts les met à jour. */
import type { Lang, Meta } from "./data.ts";
import { count, longDate, percent, signed, WIDE } from "./text.ts";
import { escape } from "./view.ts";

const items = (all: string[]) => `<ul>${all.map((s) => `<li>${s}</li>`).join("")}</ul>`;

/** Espaces insécables du français : un guillemet ou un deux-points ne reste pas seul en bout de ligne. */
const tied = (html: string) => html.replace(/« /g, "«\u00a0").replace(/ ([»:;])/g, "\u00a0$1");

export function method(meta: Meta, lang: Lang): string {
  const fr = lang === "fr", n = (value: number) => count(value, lang), p = (value: number) => percent(value, lang);
  const { since_2019: since, free_share, size } = meta.findings;
  const share = free_share.at(-1);
  const [first, last] = [meta.years[0]!, meta.years.at(-1)!];
  const date = (key: string) => { const known = longDate(meta.files[key]!.published_at, lang); return known && (fr ? `, fichier du ${known}` : `, file dated ${known}`); };
  // Calcul fait à la main pour ces deux années seulement : il disparaît si le fichier avance.
  const national = since?.from === 2019 && since.to === 2024;
  const source = (key: string, name: string) => `<a href="${escape(meta.files[key]!.page)}">${name}</a>`;
  const corrections = `<div class="scroll" tabindex="0" role="region" aria-label="${fr ? "Domaines corrigés" : "Corrected domains"}"><table><thead><tr><th scope="col">${fr ? "Dans le catalogue" : "In the catalogue"}</th><th scope="col">${fr ? "Affiché" : "Shown"}</th></tr></thead><tbody>${meta.domain_corrections.map((c) => `<tr><td>${escape(c.from)}</td><td>${escape(c.to)}</td></tr>`).join("")}</tbody></table></div>`;
  if (fr) return tied(`<h2>Ce que montrent les fichiers</h2>
${items([
    ...(since ? [`Sur les ${n(since.museums)} musées renseignés en ${since.from} et en ${since.to}, ${n(since.lower)} (${p(since.lower_pct)}) ont moins d'entrées en ${since.to}. Le musée médian est à ${signed(since.median_change_pct, lang)}.`] : []),
    ...(share ? [`En ${share.year}, ${p(share.entries_pct)} des entrées sont gratuites. La part du musée médian est de ${p(share.median_museum_pct)} : le premier chiffre décrit surtout les grands musées. Calcul sur ${n(share.museums)} musées.`] : []),
    ...(size ? [`En ${size.year}, le musée médian déclare ${n(size.median_entries)} entrées.`] : []),
    ...(national ? [`Le total des musées renseignés en 2019 et en 2024 augmente entre 4 et 5 %, une fois mis à part le Muséum national d'histoire naturelle, dont les galeries ont probablement été regroupées en 2022, et le musée Carnavalet, qui déclare très peu d'entrées en 2019. Pour lui, le fichier donne 2016 comme année de fermeture. Le résultat dépend des regroupements corrigés.`] : []),
  ])}
<h2>Ce qui est compté</h2>
${items([
    "Des entrées déclarées par les musées, pas des visiteurs différents. Une personne qui vient trois fois compte trois fois.",
    "Les « Musées de France » seulement, pas tous les musées.",
    `Les années ${first} à ${last}. Le fichier est annuel : ${last} est la dernière année publiée.`,
    "Ces chiffres ne permettent pas de mesurer un effet de la gratuité sur la fréquentation.",
  ])}
<h2>Comment lire une année</h2>
${items([
    "<strong>Cadre vide, « Sans donnée ».</strong> Le total est absent ou vaut 0 dans le fichier. Un 0 a plusieurs sens possibles : pas de réponse, musée fermé, ou entrées comptées sur une autre ligne. Ces chiffres ne disent pas lequel.",
    `<strong>Codes du classeur 2001-2016.</strong> Pour 2014 à 2016 seulement, un second fichier porte parfois « F » (fermé) ou « NC » (non communiqué). Nous citons ces deux codes, sans en faire l'explication de l'année vide.`,
    "<strong>Nombres du classeur 2001-2016.</strong> Quand une de ces années est vide et que le classeur donne un nombre, nous le citons à part. Il n'entre dans aucun calcul. Nous ne le citons pas si ces entrées sont comptées, ou probablement comptées, avec un autre musée.",
    "<strong>Total incohérent.</strong> Gratuit et payant ne font pas le total. L'année n'est pas affichée, et rien n'est corrigé.",
    "<strong>Deux déclarations.</strong> Deux lignes différentes ou répétées la même année. Aucune n'est choisie.",
    "<strong>Aucune entrée gratuite déclarée.</strong> Elle peut être nulle ou non mesurée.",
    `<strong>Part gratuite qui change de plus de ${meta.rules.share_break_pts} points</strong> par rapport à l'année précédente disponible : elle est affichée telle quelle, avec un avertissement. Ces chiffres ne disent pas pourquoi.`,
    `<strong>${meta.rules.disrupted_years.join(" et ")}</strong> sont marquées par les fermetures sanitaires.`,
  ])}
<h2>Comment deux musées sont comparés</h2>
${items([
    "Les barres des deux côtés ont la même échelle.",
    "L'évolution part de 2019, ou de la première année commune, jusqu'à la dernière année commune. Une année vide d'un seul côté n'y entre pas.",
    `Un musée est proposé comme comparable s'il a au moins un domaine en commun et des entrées entre la moitié et le double la dernière année commune. Ces bornes sont notre choix. Ne sont pas proposés : les musées reliés à un autre, ceux qui sont comptés avec le musée d'en face au moins une année, et ceux qui déclarent le même total que lui.`,
    `Quand les entrées sont multipliées ou divisées par ${WIDE} ou plus entre la première et la dernière année comparées, nous donnons les deux nombres au lieu d'un pourcentage. Ce seuil est notre choix. Ces chiffres ne disent pas pourquoi l'écart est si fort.`,
    "Une hausse ou une baisse peut venir de travaux, d'une réouverture ou d'un regroupement.",
  ])}
<h2>Regroupements</h2>
<p>Certains musées comptent, certaines années, les entrées d'autres lignes. Le total bouge alors sans que cela décrive la fréquentation.</p>
${items([
    `<strong>${meta.groupings.proven} cas prouvés</strong>, pour 2014 à 2016 : le total égale à l'unité près la somme donnée par le classeur. Nous écrivons « le périmètre a changé ».`,
    `<strong>${meta.groupings.probable} cas probables</strong> : des lignes voisines se vident quand le total monte, ou l'inverse. Nous écrivons « probablement ». Cela peut être faux.`,
    `La liste est relue jusqu'en ${meta.groupings.checked_through}, et peut être incomplète.`,
    "Des totaux identiques dans une même ville sont signalés : ils ne s'additionnent pas.",
  ])}
<h2>Noms</h2>
<p>Plusieurs lignes portent parfois le même nom. Nous affichons alors la ville et la référence, et le nom du classeur 2001-2016 quand il est plus précis, avec la mention « nommé … dans le fichier ». Jusqu'en 2021, la ligne du Muséum national d'histoire naturelle (7510508) ne compte que la Galerie d'Anatomie comparée et de Paléontologie.</p>
<h2>Domaines corrigés</h2>
<p>Les domaines viennent du catalogue Muséofile. Ces écritures ont été rapprochées :</p>
${corrections}
<h2>Sources</h2>
${items([
    `${source("attendance", "Fréquentation des Musées de France")}${date("attendance")}.`,
    `${source("catalogue", "Muséofile")}${date("catalogue")}.`,
    `${source("workbook", "Classeur 2001-2016")}${date("workbook")}.`,
    "Ministère de la Culture, Licence Ouverte. Vérification chaque semaine.",
  ])}`);
  return `<h2>What the files show</h2>
${items([
    ...(since ? [`Of the ${n(since.museums)} museums with data in both ${since.from} and ${since.to}, ${n(since.lower)} (${p(since.lower_pct)}) have fewer admissions in ${since.to}. The median museum is at ${signed(since.median_change_pct, lang)}.`] : []),
    ...(share ? [`In ${share.year}, ${p(share.entries_pct)} of admissions are free. The median museum's share is ${p(share.median_museum_pct)}: the first figure mostly describes large museums. Based on ${n(share.museums)} museums.`] : []),
    ...(size ? [`In ${size.year}, the median museum reports ${n(size.median_entries)} admissions.`] : []),
    ...(national ? ["The total for museums with data in both 2019 and 2024 rises by between 4 and 5%, once two museums are set aside: the Muséum national d'histoire naturelle, whose galleries were probably grouped in 2022, and the Musée Carnavalet, which reports very few admissions in 2019. For it, the file gives 2016 as the closing year. The result depends on which groupings are corrected."] : []),
  ])}
<h2>What is counted</h2>
${items([
    "Admissions reported by museums, not individual visitors. A person who comes three times counts three times.",
    "“Musées de France” only, not every museum in France.",
    `The years ${first} to ${last}. The file is annual: ${last} is the latest published year.`,
    "These figures cannot be used to measure an effect of free entry on attendance.",
  ])}
<h2>How to read a year</h2>
${items([
    "<strong>Empty frame, “No data”.</strong> The total is missing or is 0 in the file. A 0 can mean several things: no answer, a closed museum, or admissions counted on another row. These figures do not say which.",
    "<strong>Codes in the 2001-2016 workbook.</strong> For 2014 to 2016 only, a second file sometimes has “F” (closed) or “NC” (not communicated). We quote both codes, without using them to explain the empty year.",
    "<strong>Numbers in the 2001-2016 workbook.</strong> When one of these years is empty and the workbook gives a number, we quote it separately. It is not used in any calculation. We do not quote it if these admissions are counted, or probably counted, with another museum.",
    "<strong>Total mismatch.</strong> Free and paid do not add up to the total. The year is not shown, and nothing is corrected.",
    "<strong>Two entries.</strong> Two rows for the same year, different or repeated. Neither is chosen.",
    "<strong>No free admissions reported.</strong> There may be none, or they may not be measured.",
    `<strong>A free share that changes by more than ${meta.rules.share_break_pts} points</strong> from the previous available year is shown as it is, with a warning. These figures do not say why.`,
    `<strong>${meta.rules.disrupted_years.join(" and ")}</strong> are affected by pandemic closures.`,
  ])}
<h2>How two museums are compared</h2>
${items([
    "Bars on both sides use the same scale.",
    "The change runs from 2019, or the first shared year, to the last shared year. A year that is empty on one side is left out.",
    "A museum is suggested as similar if it shares at least one domain and has between half and twice the admissions in the last shared year. These limits are our choice. Not suggested: museums linked to another one, those counted with the facing museum in at least one year, and those reporting the same total as it.",
    `When admissions are multiplied or divided by ${WIDE} or more between the first and last years compared, we give both numbers instead of a percentage. This limit is our choice. These figures do not say why the difference is so large.`,
    "A rise or fall can come from building work, a reopening or a grouping.",
  ])}
<h2>Groupings</h2>
<p>In some years, some museums count the admissions of other rows. The total then moves without describing attendance.</p>
${items([
    `<strong>${meta.groupings.proven} proven cases</strong>, for 2014 to 2016: the total equals the sum given by the workbook, to the unit. We write “the scope changed”.`,
    `<strong>${meta.groupings.probable} probable cases</strong>: neighbouring rows go empty when the total rises, or the reverse. We write “probably”. This may be wrong.`,
    `The list is checked up to ${meta.groupings.checked_through} and may be incomplete.`,
    "Identical totals in the same town are flagged: they must not be added up.",
  ])}
<h2>Names</h2>
<p>Several rows sometimes have the same name. We then show the town and the reference, and the name from the 2001-2016 workbook when it is more precise, with the note “named … in the file”. Until 2021, the row for the Muséum national d'histoire naturelle (7510508) only counts the Galerie d'Anatomie comparée et de Paléontologie.</p>
<h2>Corrected domains</h2>
<p>Domains come from the Muséofile catalogue. These spellings were merged:</p>
${corrections}
<h2>Sources</h2>
${items([
    `${source("attendance", "Attendance of Musées de France")}${date("attendance")}.`,
    `${source("catalogue", "Muséofile")}${date("catalogue")}.`,
    `${source("workbook", "2001-2016 workbook")}${date("workbook")}.`,
    "French Ministry of Culture, Open Licence. Checked every week.",
  ])}`;
}
