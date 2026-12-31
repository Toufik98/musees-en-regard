/** Parcours d'acceptation, sur le serveur de test.sh et l'extrait complet du 28 décembre 2026. */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const link = (a: string, b: string, y?: number) => `?a=${a}&b=${b}${y ? `&y=${y}` : ""}`;
const CONCARNEAU = "2903901", DINAN = "2205001", MONTFORT = "3518801", BREST = "2901901";
const DESKTOP = { width: 1440, height: 900 };

test.beforeEach(({ page }) => { page.on("pageerror", (error) => { throw error; }); });
/** La page est à jour quand la révision de l'API est dans l'adresse. */
async function open(page: Page, path = ""): Promise<void> {
  await page.goto(path || "./");
  await expect(page).toHaveURL(/snap=/);
}
const answer = (page: Page) => page.locator("#phrase");
const right = (page: Page) => page.locator("#lecture-b");
const year = (page: Page, y: number) => page.locator(`.row:has([value="${y}"])`);

test("C1, C2 : état initial sur téléphone", async ({ page }) => {
  await open(page);
  await expect(answer(page)).toHaveText(/^Musée de la pêche, 43,2\s% d'entrées gratuites en\s2024\. Musée de préhistoire Miln-le-Rouzic, 14,8\s%\.$/);
  await expect(page.locator("#lecture-a")).toContainText(/42\s814/);
  await expect(right(page)).toContainText(/34\s933/);
  await expect(page.locator("#couverture")).toHaveText(/11 années communes sur 11\. Entrées déclarées de 2019 à 2024\s: Musée de la pêche, \+0,8\s%\s; Musée de préhistoire Miln-le-Rouzic, −4,8\s%\./);
  // Les deux chiffres de l'année choisie, sous leurs barres, dès le premier écran.
  await expect(year(page, 2024)).toBeInViewport({ ratio: 0.9 });
  for (const [side, said] of [["a", /42\s814\s*43,2\s%/], ["b", /34\s933\s*14,8\s%/]] as const) {
    const figures = year(page, 2024).locator(`.${side} .figures`);
    await expect(figures).toHaveText(said);
    await expect(figures).toBeInViewport({ ratio: 1 });
  }
  await expect(year(page, 2023).locator(".a .figures")).toBeHidden();
  // Un nom composé ne se coupe pas au trait d'union : ni dans le cartel, ni dans la phrase, ni dans l'évolution. À 320 px, il ne tient pas en 16 px dans le cartel.
  for (const width of [320, 360, 768, 1440]) {
    await page.setViewportSize({ width, height: 640 });
    for (const place of ["#cartel-b h2", "#phrase", "#couverture"]) {
      const compound = page.locator(`${place} :is(.tied, .tied-wide)`);
      await expect(compound).toHaveText(/^Miln-le-Rouzic,?$/);
      expect(await compound.evaluate((e) => e.getClientRects().length), `${place} à ${width} px`).toBe(width === 320 && place === "#cartel-b h2" ? 2 : 1);
    }
  }
});

test("deux musées de même nom ou de même ville : chacun est nommé et distingué", async ({ page }) => {
  for (const [a, b, first, second] of [
    ["6938102", "6938603", /^Musée des [Bb]eaux-[Aa]rts/, "Confluences"],
    ["1601501", "2923201", "(Angoulême)", "(Quimper)"],
    ["1729904", "1729905", "(1729904)", "(1729905)"],
  ] as const) {
    await open(page, link(a, b));
    await expect(answer(page)).toContainText(first);
    await expect(answer(page)).toContainText(second);
    await expect(answer(page)).not.toContainText("à Lyon");
  }
});

for (const lang of ["", "en/"]) test(`C1, sans JavaScript ${lang}`, async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 640 } });
  const page = await context.newPage();
  await page.goto(baseURL + lang);
  await expect(answer(page)).toContainText(lang ? "43.2%" : "43,2");
  await expect(page.locator(".bar")).toHaveCount(22);
  await expect(page.locator("#faire")).toBeHidden();
  await page.locator(".values summary").click();
  await expect(page.locator("#valeurs tbody tr")).toHaveCount(11);
  await page.goto(`${baseURL}${lang}${lang ? "method/" : "methode/"}`);
  await expect(page.locator("#methode")).toContainText(lang ? "46.6%" : "46,6");
  await context.close();
});

test("C3 : Dinan, un total à 0 ou une ligne absente sont des cadres vides", async ({ page }) => {
  await open(page, link(CONCARNEAU, DINAN, 2015));
  for (const y of [2015, 2016]) {
    await year(page, y).click();
    await expect(year(page, y).locator(".b .void")).toHaveCount(1);
    await expect(right(page)).toContainText("Sans donnée");
    await expect(right(page)).toContainText("Ces chiffres ne disent pas pourquoi.");
  }
  await year(page, 2019).click();
  await expect(right(page)).toContainText(/19\s080/);
  await expect(year(page, 2019).locator(".b .figures")).toHaveText(/19\s080\s*100\s%/);
  await expect(page.locator("main")).not.toContainText(/\b0 entrée/);
});

test("année vide : le nombre du classeur est cité à part, sauf s'il est compté avec un autre musée", async ({ page }) => {
  await open(page, link(CONCARNEAU, "2123101", 2015));
  await expect(year(page, 2015).locator(".b .void")).toHaveCount(1);
  await expect(right(page)).toContainText(/Sans donnée.*Le classeur 2001-2016 du ministère indique 64\s708 entrées pour cette année\. Ce nombre n'entre dans aucun calcul\./);
  await expect(page.locator("#couverture")).toContainText(/10\sannées communes sur\s11/);
  await year(page, 2016).click();
  await expect(right(page)).not.toContainText("classeur");
  await open(page, `en/${link(CONCARNEAU, "7511402", 2016)}`);
  await expect(right(page)).toContainText("The ministry's 2001-2016 workbook gives 512,284 admissions for this year. This number is not used in any calculation.");
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.locator(".total").evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
  // L'ancien muséum de Lyon : 880 596 est le total de Confluences.
  await open(page, link(CONCARNEAU, "6938602", 2015));
  await expect(right(page)).toContainText("Sans donnée");
  await expect(page.locator("main")).not.toContainText(/880\s596|classeur/);
});

test("C4 : aucune donnée, aucune année commune, pas d'affiche", async ({ page }) => {
  await open(page, link(CONCARNEAU, MONTFORT));
  await expect(answer(page)).toHaveText("Aucune année commune. Choisissez un autre musée.");
  await expect(page.locator(".b .void")).toHaveCount(11);
  await expect(page.locator("#faire")).toBeDisabled();
});

test("C5 : Brest, 2022 vide d'un seul côté", async ({ page }) => {
  await open(page, link(CONCARNEAU, BREST));
  await expect(page.locator("#couverture")).toContainText("10 années communes sur 11");
  await expect(page.locator(".b .void")).toHaveCount(1);
  await expect(year(page, 2022).locator(".b .void")).toHaveCount(1);
});

for (const [name, ref, y, said] of [
  ["C6 : Grignan, total incohérent", "2614601", 2017, /Total incohérent avec le détail, non affiché\./],
  ["C7 : Le Mans, deux déclarations", "7218102", 2021, /Deux déclarations pour cette année, non affichées\./],
  ["C8 : Vitré, gratuité à 0", "3536002", 2024, /78\s000.*Aucune entrée gratuite déclarée\s: nulle ou non mesurée\./],
  ["C9 : Bintinais, rupture de la part gratuite", "3523803", 2024, /3,6\s% gratuites.*La part gratuite change de plus de 50 points par rapport à l'année précédente disponible\. Ces chiffres ne disent pas pourquoi\./],
  ["C10 : Troyes, nom absent du fichier", "1038703", 2024, /9\s204/],
] as const) test(name, async ({ page }) => {
  await open(page, link(CONCARNEAU, ref, y));
  await expect(right(page)).toHaveText(said);
  if (ref === "2614601" || ref === "7218102") await expect(right(page)).not.toContainText(/\d\s\d{3}/);
  if (ref === "3536002") await expect(answer(page)).toContainText("aucune entrée gratuite déclarée");
  if (ref === "1038703") await expect(page.locator("#cartel-b")).toContainText("Musée de la Renaissance en Champagne");
});

test("C10 : une référence sans son zéro initial, un nom qui change avec l'année", async ({ page }) => {
  await open(page, link("810501", "7510508", 2021));
  await expect(page).toHaveURL(/a=0810501/);
  await expect(page.locator("#cartel-b")).toContainText("Galerie d'Anatomie comparée et de Paléontologie");
  await expect(page.locator("#cartel-b")).toContainText("nommé « Muséum national d'histoire naturelle » dans le fichier");
  await year(page, 2022).click();
  await expect(page.locator("#cartel-b h2")).toHaveText("Muséum national d'histoire naturelle");
  await expect(right(page)).toContainText("Le périmètre compté a probablement changé");
});

test("C11 : un musée relié n'est pas proposé, et porte l'avertissement s'il est choisi", async ({ page }) => {
  await open(page);
  await page.locator("[data-change=b]").click();
  await expect(page.locator("#comparables button")).toHaveCount(8);
  await expect(page.locator("#comparables [data-ref='5618101']")).toHaveCount(0);
  await expect(page.locator("#comparables-regle")).toContainText("Au moins un domaine en commun");
  await page.getByLabel("Nom ou ville").fill("port louis marine");
  await page.locator("#cadres [data-ref='5618101']").click();
  await expect(page.locator("#mur")).toBeHidden();
  await expect(page.locator("#reserves")).toContainText("Ses entrées y sont peut-être déjà comptées.");
});

test("C12 : l'affiche, en image, en SVG et en texte", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await open(page);
  await page.getByRole("button", { name: "Faire l'affiche" }).click();
  const image = page.locator("#affiche-image");
  await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#affiche-etat")).toHaveText("");
  await expect(image).toHaveAttribute("alt", /Musée de la pêche, Concarneau/);
  const [svg] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Fichier SVG" }).click()]);
  expect(svg.suggestedFilename()).toBe("musees-en-regard-2903901-5603401.svg");
  const drawing = readFileSync((await svg.path())!, "utf8").replace(/\u00a0/g, " ");
  for (const part of ["Concarneau", "Carnac", "2014-2024 : 11 années communes sur 11", "Ministère de la Culture, Licence Ouverte. Fichier du 28 décembre 2026.", "https://tferhat.com/projects/musees-en-regard/?a=2903901&amp;b=5603401"]) expect(drawing).toContain(part);
  expect(drawing).not.toMatch(/<image|url\(http/);
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Image PNG" }).click()]);
  const bytes = readFileSync((await png.path())!);
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([2480, 3507]);
  await page.getByText("Le texte de l'affiche").click();
  await expect(page.locator("#affiche-texte")).toContainText("Des entrées, pas des visiteurs différents.");
  expect(asked.filter((url) => !url.startsWith("blob:") && new URL(url).hostname !== "127.0.0.1")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Faire l'affiche" })).toBeFocused();
});

test("C13 : clavier seul à 360 px, deux musées, une année, l'affiche", async ({ page }) => {
  await open(page);
  await page.locator("[data-change=a]").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#mur-titre")).toBeFocused();
  const frames = page.locator("#cadres button");
  await expect(frames).toHaveCount(60);
  await page.getByLabel("Nom ou ville").focus();
  await page.keyboard.type("quimper");
  await expect(frames.first()).toContainText("Quimper");
  await frames.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(frames.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  const name = await frames.first().locator(".who").innerText();
  await page.keyboard.press("Enter");
  await expect(page.locator("#mur")).toBeHidden();
  await expect(page.locator("[data-change=a]")).toBeFocused();
  await expect(page.locator("#cartel-a h2")).toHaveText(name);

  await page.locator("[data-change=b]").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#mur-titre")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-change=b]")).toBeFocused();

  await page.locator("[value='2024']").focus();
  await page.keyboard.press("ArrowUp");
  await expect(answer(page)).toContainText("en 2023");
  await expect(page.locator("[value='2023']")).toBeFocused();
  await page.locator("#faire").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.locator("#affiche-image").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

test("mur : flèches d'une rangée à l'autre, suite, filtres, recherche vide, musée d'en face", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await page.locator("[data-change=b]").click();
  const frames = page.locator("#cadres button");
  await expect(frames).toHaveCount(60);
  await expect(page.locator("#mur-etat")).toHaveText(/^1\s246 musées\.$/);
  await frames.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(frames.nth(6)).toBeFocused();
  await page.locator("#mur-suite").click();
  await expect(frames).toHaveCount(120);
  await expect(frames.nth(60)).toBeFocused();
  await page.getByLabel("Région").selectOption("Bretagne");
  await expect(page.locator("#mur-etat")).toHaveText("38 musées.");
  await expect(page.locator("#comparables-bloc")).toBeHidden();
  await page.getByLabel("Nom ou ville").fill("peche concarneau");
  await expect(frames).toHaveCount(1);
  await expect(frames.first()).toContainText("Déjà accroché en face");
  await frames.first().click({ force: true });
  await expect(page.locator("#mur")).toBeVisible();
  await page.getByLabel("Nom ou ville").fill("zzz");
  await expect(page.locator("#mur-etat")).toHaveText("Aucun musée trouvé. Seuls les « Musées de France » figurent ici.");
});

test("C16 : le lien copié rend la même vue ; retour du navigateur ; révision signalée", async ({ browser, page, baseURL }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, link(CONCARNEAU, BREST, 2019));
  await page.getByRole("button", { name: "Copier le lien" }).click();
  await expect(page.locator("#lien-etat")).toHaveText("Lien copié.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/\?a=2903901&b=2901901&y=2019&snap=[0-9a-f]+$/);
  const sentence = await answer(page).innerText();
  const context = await browser.newContext({ baseURL: baseURL! });
  const fresh = await context.newPage();
  await open(fresh, copied);
  await expect(answer(fresh)).toHaveText(sentence);
  await expect(fresh.locator("#etat")).not.toContainText("révisées");
  await fresh.goto(copied.replace(/snap=.*/, "snap=000000000000"));
  await expect(fresh.locator("#etat")).toContainText("Données révisées depuis la création de ce lien.");
  await context.close();

  await page.locator("[data-change=b]").click();
  await page.locator("#comparables button").first().click();
  await expect(page.locator("#mur")).toBeHidden();
  await expect(page.locator("#cartel-b")).not.toContainText("Brest");
  await page.goBack();
  await expect(page.locator("#cartel-b")).toContainText("Brest");
  await expect(answer(page)).toHaveText(sentence);
});

test("lien abîmé, musée inconnu, deux fois le même", async ({ page }) => {
  await open(page, "?a=2903901&b=5603401&y=20x");
  await expect(page.locator("#etat")).toContainText("Ce lien est incomplet");
  await open(page, link(BREST, "9999999"));
  await expect(page.locator("#etat")).toContainText("Le musée 9999999 n'est pas dans le fichier.");
  await expect(page.locator("#cartel-a")).toContainText("Brest");
  await open(page, link("9999998", "9999999"));
  await expect(page.locator("#etat")).toContainText("voici la paire de départ");
  await open(page, link(BREST, BREST));
  await expect(page.locator("#cartel-a")).toContainText("Concarneau");
  await expect(page.locator("#etat")).toContainText("Ce lien donne deux fois le même musée. Il en faut deux différents");
  await expect(page.locator("#etat")).not.toContainText("incomplet");
});

test("évolution : deux nombres au-delà de trois fois, un pourcentage en dessous", async ({ page }) => {
  await open(page, link("7510508", "7510307", 2022));
  const said = page.locator("#couverture");
  await expect(said).toContainText(/histoire naturelle, 372\s831 entrées en\s2019, 1\s655\s410 en\s2024 \(périmètre changé ou probablement changé/);
  await expect(said).toContainText(/Carnavalet - histoire de Paris, 7\s870 entrées en\s2019, 874\s743 en\s2024\./);
  await expect(said).toContainText(/Carnavalet - histoire de Paris\s: écart très fort entre ces deux années\. Ces chiffres ne disent pas pourquoi\./);
  await expect(page.locator("body")).not.toContainText(/11\s014/);
  await page.locator("#faire").click();
  await expect(page.locator("#affiche-texte")).toContainText(/7\s870 entrées en\s2019, 874\s743 en\s2024/);
  await expect(page.locator("#affiche-texte")).toContainText("Ces chiffres ne disent pas pourquoi.");
  expect((await (await page.request.get(await page.locator("#csv").getAttribute("href") ?? "")).text())).toContain("7870");
  // À la baisse (Vannes), puis juste sous le seuil (Vitré, multiplié par 2,9), en anglais.
  await open(page, `en/${link("5626002", "3536002")}`);
  await expect(said).toContainText(/8,611 admissions in\s2019, 223 in\s2024; .*, \+188\.9%\. .*: very large difference between these two years\. These figures do not say why\./);
});

test("latence et erreur : la page reste lisible, puis Réessayer", async ({ page }) => {
  await page.route("**/api/v1/compare?*", (route) => route.abort());
  await page.goto(link(CONCARNEAU, BREST));
  await expect(page.locator("#etat")).toHaveText("Ce musée n'a pas pu être chargé.");
  await expect(answer(page)).toContainText("Musée de la pêche");
  await page.unroute("**/api/v1/compare?*");
  await page.route("**/api/v1/compare?*", async (route) => { await new Promise((done) => setTimeout(done, 1200)); await route.continue(); });
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.locator(".duel")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#etat")).toHaveText("Chargement des deux musées demandés…");
  await expect(page.locator("#cartel-b")).toContainText("Brest");
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeHidden();
  // Dans le mur, la paire affichée ne bouge pas tant que la nouvelle n'est pas là.
  await page.unroute("**/api/v1/compare?*");
  await page.route("**/api/v1/compare?*", (route) => route.abort());
  await page.locator("[data-change=b]").click();
  await page.locator("#comparables button").first().click();
  await expect(page.locator("#mur-etat")).toHaveText("Ce musée n'a pas pu être chargé.");
  await page.unroute("**/api/v1/compare?*");
  await page.locator("#mur-reessayer").click();
  await expect(page.locator("#mur")).toBeHidden();
  await expect(page.locator("#cartel-b")).not.toContainText("Brest");
});

const TWINS = [["5618101", "Musée de la Compagnie des Indes", [2014, 2015, 2022]], ["5618102", "Musée national de la marine", [2014, 2015, 2022]],
  ["0615501", "Musée national de Vallauris (la Guerre et la Paix de Picasso)", [2015, 2016]], ["0615502", "Musée Magnelli - musée de la céramique", [2015, 2016]]] as const;
for (const [ref, twin, years] of TWINS) test(`même total qu'un autre musée : ${ref} le nomme, sous ses propres chiffres`, async ({ page, request }) => {
  const { a } = await (await request.get(`api/v1/compare?a=${ref}&b=${CONCARNEAU}`)).json();
  for (const y of years) {
    await open(page, link(ref, CONCARNEAU, y));
    await expect(page.locator("#etat")).not.toContainText("n'a pas pu");
    await expect(page.locator("#lecture-a")).toContainText(`Même total que ${twin}`);
    expect((await page.locator("#lecture-a .total").innerText()).replace(/\D/g, "")).toBe(String(a.years.find((e: { year: number }) => e.year === y).total));
    await expect(page.locator("#cartel-a h2")).toHaveText(a.name.charAt(0).toUpperCase() + a.name.slice(1));
    await expect(page.locator("#reserves")).toContainText(`même total que ${twin}`);
  }
  await expect(page.locator("#csv")).toHaveAttribute("href", new RegExp(`a=${ref}&b=${CONCARNEAU}`));
});

/** Tout ce qui se lit ou s'emporte : une page mélangée ne peut pas rester la même. */
const everything = (page: Page) => page.evaluate(() => [...["phrase", "cartel-a", "cartel-b", "annees", "lecture-a", "lecture-b", "couverture", "echelle", "reserves", "valeurs"].map((id) => document.getElementById(id)!.innerHTML),
  (document.getElementById("csv") as HTMLAnchorElement).href, (document.getElementById("langue") as HTMLAnchorElement).href, document.querySelector<HTMLInputElement>("#annees :checked")!.value]);
test("une réponse illisible ne change rien à la page : ni au mur, ni au retour, ni au départ", async ({ page }) => {
  const spoil = () => page.route("**/api/v1/compare?*", async (route) => {
    const response = await route.fetch(), body = await response.json();
    for (const y of body.b.years) y.perimeter = null;
    await route.fulfill({ response, json: body });
  });
  await open(page, link(CONCARNEAU, BREST, 2019));
  const before = await everything(page);
  await spoil();
  await page.locator("[data-change=b]").click();
  await page.locator("#comparables button").first().click();
  await expect(page.locator("#mur-etat")).toHaveText("Ce musée n'a pas pu être chargé.");
  await page.keyboard.press("Escape");
  expect(await everything(page)).toEqual(before);
  await expect(page).toHaveURL(/b=2901901&y=2019/);

  await page.goto(link("5618101", DINAN, 2022));
  await expect(page.locator("#etat")).toHaveText("Ce musée n'a pas pu être chargé.");
  await expect(page.locator("#cartel-a")).toContainText("Musée de la pêche");
  await expect(page.locator("#lecture-a")).toContainText(/42\s814/);
  await expect(page.locator("#csv")).toHaveAttribute("href", /a=2903901&b=5603401/);
  await page.unroute("**/api/v1/compare?*");
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.locator("#cartel-a")).toContainText("Port-Louis");
});

test("clavier : fermer le mur ou l'affiche ne reprend pas le focus après coup", async ({ page }) => {
  await open(page);
  for (const [opener, dialog] of [["[data-change=b]", "#mur"], ["#faire", "#affiche"]] as const) {
    await page.locator(opener).click();
    await expect(page.locator(dialog)).toBeVisible();
    // L'événement « close » arrive après la fermeture : un visiteur rapide est déjà ailleurs.
    await page.evaluate((id) => new Promise((done) => {
      const box = document.querySelector<HTMLDialogElement>(id)!;
      box.addEventListener("close", () => setTimeout(done), { once: true });
      box.close();
      document.querySelector<HTMLInputElement>("#annees :checked")!.focus();
    }), dialog);
    await expect(page.locator("#annees :checked")).toBeFocused();
  }
  await page.keyboard.press("ArrowUp");
  await expect(answer(page)).toContainText("en 2023");
});

test("clavier : une année choisie avant l'arrivée des données garde le focus et reste choisie", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/compare?*", async (route) => { await held; await route.continue(); });
  await page.goto("./");
  await page.locator("[value='2024']").focus();
  await page.keyboard.press("ArrowUp");
  await expect(answer(page)).toContainText("en 2023");
  const answered = page.waitForResponse("**/api/v1/compare?*");
  release();
  await answered;
  await expect(page.locator(".duel")).not.toHaveAttribute("aria-busy", "true");
  await expect(page.locator("[value='2023']")).toBeFocused();
  await expect(answer(page)).toContainText("en 2023");
  await page.keyboard.press("ArrowUp");
  await expect(answer(page)).toContainText("en 2022");
});

test("un tableau qui montre qu'il s'ouvre", async ({ page }) => {
  await open(page);
  const summary = page.locator(".values summary"), sign = () => summary.evaluate((e) => getComputedStyle(e, "::before").content);
  expect(await sign()).toContain("+");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#valeurs")).toBeVisible();
  expect(await sign()).toContain("−");
});

test("zéro entrée gratuite : « aucune déclarée », jamais « 0 », sauf dans le CSV", async ({ page, request }) => {
  for (const [path, none, beside] of [["", "aucune déclarée", "aucune gratuite déclarée"], ["en/", "none reported", "none reported as free"]] as const) {
    await open(page, path + link(CONCARNEAU, "3536002", 2024));
    await expect(year(page, 2024).locator(".b .figures")).toContainText(beside);
    await expect(right(page)).toContainText(none);
    await page.locator(".values summary").click();
    await expect(page.locator("#valeurs tbody tr").last()).toContainText(none);
    await page.locator("#faire").click();
    await expect(page.locator("#affiche-texte")).toContainText(none);
    for (const text of [await page.locator("main").innerText(), await page.locator("#affiche-texte").innerHTML()]) expect(text).not.toMatch(/(^|[^\d.,])0([.,]0)?\s?(%|gratuites|free)/);
    await page.locator("#fermer").click();
  }
  // Quatre entrées gratuites sur 26 327 : ni zéro, ni « 0,0 % ».
  await open(page, link(CONCARNEAU, "2904601", 2021));
  await expect(right(page)).toContainText(/Moins de 0,1\s% gratuites/);
  await expect(year(page, 2021).locator(".b .figures")).toContainText(/moins de 0,1\s%/);
  const csv = await (await request.get(`api/v1/compare.csv${link(CONCARNEAU, "3536002")}`)).text();
  expect(csv).toMatch(/3536002,.*,2024,.*,78000,0,78000,0/);
});

test("langue : la paire suit ; adresse inconnue : 404 avec un retour", async ({ page }) => {
  await open(page, link(CONCARNEAU, BREST, 2019));
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/\?a=2903901&b=2901901&y=2019/);
  await expect(answer(page)).toContainText("in 2019");
  expect((await page.goto("rien"))!.status()).toBe(404);
  await page.getByRole("link", { name: "Revenir au face-à-face" }).click();
  await expect(answer(page)).toContainText("Musée de la pêche");
});

for (const width of [320, 360, 768]) test(`texte à 200 % : rien ne déborde, aucun nombre ni nom coupé à ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const check = async (where: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), where).toBeLessThanOrEqual(0);
    expect(await page.locator("dialog[open]").evaluateAll((all) => all.map((d) => d.scrollWidth - d.clientWidth).filter((n) => n > 0)), where).toEqual([]);
    // Un nombre, ou un mot d'un nom de musée ou de ville, tient sur une seule ligne et dans l'écran ; une césure montre son trait d'union.
    expect(await page.evaluate(() => {
      const cut: string[] = [], walk = document.createTreeWalker(document.querySelector("dialog[open]") ?? document.body, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const box = node.parentElement!;
        if (!box.checkVisibility() || box.closest(".scroll, script, .skip")) continue;
        const name = box.closest(".name, .city, .who, .where, .claim");
        for (const found of node.textContent!.matchAll(name ? /[^\s\u00ad-]+/g : /\d[\d\u00a0.,]*\d/g)) {
          const range = document.createRange();
          // Lettre par lettre : le trait d'union d'une césure compte sinon avec la syllabe qui le suit.
          const rects = [...found[0]].flatMap((_, i) => {
            range.setStart(node, found.index + i);
            range.setEnd(node, found.index + i + 1);
            return [...range.getClientRects()].slice(-1);
          });
          if (new Set(rects.map((r) => Math.round(r.top))).size > 1 || rects.some((r) => r.right > innerWidth + 1 || r.left < -1)) cut.push(found[0]);
        }
      }
      return cut;
    }), where).toEqual([]);
  };
  const enlarge = () => page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  for (const path of ["", link("7510508", DINAN, 2022), link("7510508", "3536002", 2024), link("1305507", CONCARNEAU, 2024), "methode/"]) {
    await page.goto(path || "./");
    await page.waitForLoadState("networkidle");
    await enlarge();
    await check(path);
  }
  await open(page);
  await enlarge();
  await page.locator(".values summary").click();
  await check("tableau");
  await page.locator("#faire").click();
  await expect.poll(() => page.locator("#affiche-image").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await check("affiche");
  await page.locator("#fermer").click();
  await page.locator("[data-change=b]").click();
  await expect(page.locator("#cadres button")).toHaveCount(60);
  await expect(page.locator("#comparables button")).toHaveCount(8);
  await check("mur");
});

test("affiche sans ses polices : rien à enregistrer ni à imprimer, puis Réessayer", async ({ page }) => {
  await open(page);
  await page.route("**/*.woff2", (route) => route.abort());
  await page.locator("#faire").click();
  await expect(page.locator("#affiche-etat")).toHaveText("L'affiche n'a pas pu être créée. Vérifiez la connexion, puis réessayez.");
  await expect(page.locator("#affiche button:visible, #affiche .button:visible")).toHaveText(["Réessayer", "Fermer"]);
  await expect(page.locator("#affiche-feuille")).toBeHidden();
  await expect(page.locator("body")).not.toHaveClass(/printing/);
  // Le clavier arrive sur « Réessayer », et y revient après un second échec.
  await expect(page.locator("#affiche-reessayer")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#affiche-etat")).toHaveText("L'affiche n'a pas pu être créée. Vérifiez la connexion, puis réessayez.");
  await expect(page.locator("#affiche-reessayer")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#fermer")).toBeFocused();
  await page.unroute("**/*.woff2");
  await page.locator("#affiche-reessayer").click();
  await expect.poll(() => page.locator("#affiche-image").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#affiche-etat")).toHaveText("");
  await expect(page.locator("#affiche button:visible, #affiche .button:visible")).toHaveText(["Image PNG", "Fichier SVG", "Imprimer", "Fermer"]);
  await expect(page.locator("#fermer")).toBeFocused();
  await expect(page.locator("body")).toHaveClass(/printing/);
});

test("affiche fermée avant son échec : le focus reste sur la page", async ({ page }) => {
  await open(page);
  let fail = () => {};
  const asked = new Promise<void>((seen) => page.route("**/bodoni-moda-*.woff2", async (route) => {
    const held = new Promise<void>((done) => { fail = done; });
    seen();
    await held;
    await route.abort();
  }));
  await page.locator("#faire").click();
  await asked;
  await page.keyboard.press("Escape");
  await expect(page.locator("#faire")).toBeFocused();
  fail();
  await expect(page.locator("#affiche-etat")).toHaveText(/pas pu être créée/);
  await expect(page.locator("#faire")).toBeFocused();
  await expect(page.locator("#affiche")).toBeHidden();
});

for (const path of ["./", link("7510508", "3536002", 2024)]) test(`police lente : la page garde celle du système, et rien ne bouge quand la police arrive (${path})`, async ({ page }) => {
  let release = () => {};
  const late = new Promise<void>((done) => { release = done; });
  await page.route("**/*.woff2", async (route) => { await late; await route.continue(); });
  const tops = () => page.locator("h1, h2, p, .row").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
  await page.goto(path, { waitUntil: "commit" });
  await expect(page).toHaveURL(/snap=/);
  await page.waitForTimeout(400);
  const before = await tops();
  const arrived = page.waitForResponse("**/*.woff2");
  release();
  await arrived;
  await page.waitForTimeout(300);
  expect(await tops()).toEqual(before);
  // L'affiche, elle, attend ses polices.
  await page.locator("#faire").click();
  await expect.poll(() => page.locator("#affiche-image").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.family.includes("Affiche") && f.status === "loaded").length)).toBe(2);
});

for (const width of [320, 360, 768, 1024, 1440]) test(`aucun débordement, aucune cible trop petite à ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const check = async (where: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), where).toBeLessThanOrEqual(0);
    expect(await page.locator("dialog[open]").evaluateAll((all) => all.map((d) => d.scrollWidth - d.clientWidth).filter((n) => n > 0)), where).toEqual([]);
    expect(await page.locator("button:visible, .button:visible, select:visible, summary:visible, [type=search]:visible").evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 40).map((e) => e.outerHTML.slice(0, 80))), where).toEqual([]);
  };
  for (const path of ["methode/", "en/method/", "en/", link("7510508", DINAN, 2022)]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await check(path);
  }
  // Même échelle pour toutes les années, même à côté de « aucune gratuite déclarée ».
  // Un nom composé, insécable, reste dans son cadre.
  await page.goto("./");
  expect(await page.locator(".cartels h2").evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
  await page.goto(link("7510508", "3536002", 2024));
  await expect(page).toHaveURL(/snap=/);
  expect(new Set(await page.locator("#annees .bar").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().width)))).size).toBe(1);
  await check("aucune gratuite déclarée");
  expect(await page.locator("#annees .figures > *:visible").evaluateAll((all) => all.filter((e) => { const [own, half] = [e, e.closest(".half")!].map((x) => x.getBoundingClientRect()) as [DOMRect, DOMRect]; return own.left < half.left - 0.5 || own.right > half.right + 0.5 || own.bottom > half.bottom + 0.5; }).length)).toBe(0);
  expect(await page.locator(".total").evaluateAll((all) => all.map((e) => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
  await page.locator(".values summary").click();
  await check("tableau ouvert");
  await page.locator("#faire").click();
  await expect.poll(() => page.locator("#affiche-image").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await check("affiche");
  await page.locator("#fermer").click();
  await page.locator("[data-change=b]").click();
  await expect(page.locator("#cadres button")).toHaveCount(60);
  await check("mur");
});
