/** Des noms entiers dans leur cadre, sans attendre la police : la largeur est estimée lettre par lettre, la même au build et dans le navigateur. */
import { escape } from "./view.ts";

/** Par lettre, en centièmes de corps gras, la plus grande largeur entre Bodoni Moda, Georgia (iPhone) et Noto Serif (Android) :
 * à la première visite, une police qui tarde laisse la place à celle du téléphone, plus large de 5 à 10 %. */
const WIDTHS: [number, string][] = [
  [28, "'’"],
  [32, ",."],
  [34, "j"],
  [36, ":ilîï"],
  [38, "-"],
  [40, "ft"],
  [42, "°"],
  [44, "()IÎÏ"],
  [52, "\"/crszç"],
  [56, "17eèéêë"],
  [58, "y"],
  [60, "5Javàâä"],
  [62, "23g"],
  [64, "469Sbkoqxôö"],
  [66, "dp"],
  [68, "8FLTZhnuùûü"],
  [70, "0P–"],
  [72, "CEÇÈÉÊË"],
  [74, "Y"],
  [76, "B"],
  [78, "AVÀÂ"],
  [80, "GRX"],
  [82, "KOQÔ"],
  [84, "&DNUÛ"],
  [86, "w"],
  [88, "æ"],
  [92, "H"],
  [94, "œ"],
  [102, "Mm"],
  [110, "Œ"],
  [112, "W"],
];
const LETTERS = new Map(WIDTHS.flatMap(([width, letters]) => [...letters].map((letter) => [letter, width / 100] as const)));
export const wide = (text: string): number => [...text].reduce((sum, letter) => sum + (LETTERS.get(letter) ?? 0.65), 0);

const VOWEL = /[aeiouyàâäéèêëîïôöùûüœæ]/iu, PAIR = /^(?:[bcfgkp]l|[bcdfgkptv]r|[cpt]h|gn)/iu, MUTE = /^[^aeiouyàâäéèêëîïôöùûüœæ]+u?es?$/iu;
/** Césure française : avant une consonne, ou deux inséparables, suivie d'une voyelle ; trois lettres au moins de chaque côté,
 * deux au début s'il n'y a pas mieux ; jamais devant une syllabe muette. */
export function hyphenate(word: string): string {
  const cuts = (letters: string, least: number) => [...letters].map((letter, i) => {
    const rest = letters.slice(i), vowel = letters[i + (PAIR.test(rest) ? 2 : 1)] ?? "";
    return (i >= least && rest.length >= 3 && VOWEL.test(letters.slice(0, i)) && !VOWEL.test(letter) && VOWEL.test(vowel) && !PAIR.test(letters.slice(i - 1)) && !MUTE.test(rest) ? "\u00ad" : "") + letter;
  }).join("");
  return word.replace(/^hydro(?=é)/iu, "$&\u00ad").replace(/\p{L}{6,}/gu, (letters) => [3, 2].map((least) => cuts(letters, least)).find((cut) => cut !== letters) ?? letters);
}

/** Un mot plus large que « limit » se coupe à ses traits d'union, sinon par césure ; les autres restent entiers. */
export function whole(text: string, limit: number): string {
  return text.split(/(\s+)/).map((word) => {
    const bound = word.includes("-");
    if (wide(word) <= limit) return bound ? `<span class="tied">${escape(word)}</span>` : escape(word);
    const cut = escape(word.split(/(?<=-)/).map((part) => wide(part) <= limit ? part : hyphenate(part)).join(""));
    return bound && wide(word) <= 7.75 ? `<span class="tied-wide">${cut}</span>` : cut;
  }).join("");
}
/** Largeur du mot le plus large, en quarts de corps, avec 4 % de marge : la feuille de style en tire la taille du nom. */
export function step(name: string): number {
  const words = name.split(/\s+/).flatMap((word) => word.length > 14 ? word.split(/(?<=-)/) : [word]);
  return Math.min(39, Math.ceil(Math.max(...words.map(wide)) * 4.16));
}
