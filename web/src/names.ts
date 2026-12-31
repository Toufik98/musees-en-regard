/** Des noms entiers dans leur cadre, sans attendre la police : la largeur est estimée lettre par lettre, la même au build et dans le navigateur. */
import { escape } from "./view.ts";

/** Largeurs de Bodoni Moda 600, en centièmes de corps. Work Sans 600 est au plus 12 % plus large. */
const WIDTHS: [number, string][] = [
  [24, "',.:’"],
  [32, "ij°îï"],
  [34, "l"],
  [36, "()-t"],
  [40, "IfÎÏ"],
  [44, "\"s"],
  [48, "1rz"],
  [50, "J"],
  [52, "/57ceçèéêë"],
  [54, "–"],
  [56, "3aovàâäôö"],
  [58, "28xy"],
  [60, "69FLSZhnuùûü"],
  [62, "4EbdgkpqÈÉÊË"],
  [64, "0"],
  [66, "P"],
  [68, "BT"],
  [70, "CÇ"],
  [72, "UÛ"],
  [74, "DKRY"],
  [76, "GNOQÔ"],
  [78, "AHVXÀÂ"],
  [80, "w"],
  [84, "&æ"],
  [88, "Mmœ"],
  [98, "Œ"],
  [106, "W"],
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
    return bound && wide(word) <= 7.1 ? `<span class="tied-wide">${cut}</span>` : cut;
  }).join("");
}
/** Largeur du mot le plus large, en quarts de corps, avec 4 % de marge : la feuille de style en tire la taille du nom. */
export function step(name: string): number {
  const words = name.split(/\s+/).flatMap((word) => word.length > 14 ? word.split(/(?<=-)/) : [word]);
  return Math.min(35, Math.ceil(Math.max(...words.map(wide)) * 4.16));
}
