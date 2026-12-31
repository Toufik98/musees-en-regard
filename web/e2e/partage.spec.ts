/** Plan de site, liens partagés et données structurées. Le même fichier dans les quatre applications de données. */
import { expect, type Page, test } from "@playwright/test";

const SITE = "https://tferhat.com";
const LANGS = ["fr", "en"] as const;
/** Adresse publique servie par le serveur d'essai. */
const local = (url: string, baseURL: string) => { expect(url).toMatch(new RegExp(`^${SITE}${new URL(baseURL).pathname}`)); return new URL(new URL(url).pathname, baseURL).href; };
const attribute = (page: Page, selector: string, name = "content") => page.locator(selector).getAttribute(name);
const alternates = (page: Page) => page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => Object.fromEntries(links.map((l) => [l.getAttribute("hreflang"), l.getAttribute("href")])));

test("chaque page du plan de site est complète pour les moteurs et les liens partagés", async ({ page, request, baseURL }) => {
  const plan = await request.get("sitemap.xml");
  expect(plan.status()).toBe(200);
  expect(plan.headers()["content-type"]).toMatch(/xml/);
  const xml = await plan.text();
  const entries = await page.evaluate((text) => {
    const read = new DOMParser().parseFromString(text, "application/xml");
    if (read.querySelector("parsererror")) throw new Error("Plan de site illisible");
    return [...read.querySelectorAll("url")].map((u) => ({
      url: u.querySelector("loc")!.textContent, langs: Object.fromEntries([...u.getElementsByTagName("xhtml:link")].map((l) => [l.getAttribute("hreflang"), l.getAttribute("href")])),
    }));
  }, xml);
  const urls = entries.map(({ url }) => url);
  expect(urls).toHaveLength(4);
  expect(new Set(urls).size).toBe(4);

  const refused: string[] = [];
  page.on("console", (message) => { if (/content security policy|refused/i.test(message.text())) refused.push(message.text()); });
  const titles = new Set<string>();
  for (const { url, langs } of entries) {
    const answer = await page.goto(local(url, baseURL!));
    expect(answer!.status(), url).toBe(200);
    expect(answer!.headers()["content-security-policy"], url).toContain("script-src 'self';");
    const lang = await attribute(page, "html", "lang") as (typeof LANGS)[number];
    expect(LANGS).toContain(lang);
    expect(await attribute(page, 'link[rel="canonical"]', "href")).toBe(url);
    expect(await alternates(page), url).toEqual(langs);
    expect(Object.keys(langs)).toEqual([...LANGS]);
    expect(langs[lang]).toBe(url);
    // L'autre langue renvoie à celle-ci : elle est dans le plan, avec les deux mêmes adresses.
    expect(entries.find((e) => e.url === langs[lang === "fr" ? "en" : "fr"])!.langs).toEqual(langs);

    const title = await page.title();
    titles.add(title);
    expect(await attribute(page, 'meta[property="og:title"]')).toBe(title);
    expect(await attribute(page, 'meta[property="og:description"]')).toBe(await attribute(page, 'meta[name="description"]'));
    expect(await attribute(page, 'meta[property="og:type"]')).toBe("website");
    expect(await attribute(page, 'meta[property="og:url"]')).toBe(url);
    expect(await attribute(page, 'meta[property="og:locale"]')).toBe({ fr: "fr_FR", en: "en_GB" }[lang]);
    expect((await attribute(page, 'meta[property="og:image:alt"]'))!.length).toBeGreaterThan(20);
    expect(await attribute(page, 'meta[name="twitter:card"]')).toBe("summary_large_image");

    const image = await attribute(page, 'meta[property="og:image"]');
    const picture = await request.get(local(image!, baseURL!));
    expect(picture.status()).toBe(200);
    expect(picture.headers()["content-type"]).toBe("image/png");
    const bytes = await picture.body();
    expect(bytes.length).toBeLessThan(200_000);
    // Largeur et hauteur écrites dans le fichier PNG.
    const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    expect(size).toEqual([1200, 630]);
    expect([Number(await attribute(page, 'meta[property="og:image:width"]')), Number(await attribute(page, 'meta[property="og:image:height"]'))]).toEqual(size);

    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(data).toMatchObject({ "@context": "https://schema.org", "@type": "WebApplication", inLanguage: lang, image, isAccessibleForFree: true });
    expect(urls).toContain(data.url);
    expect(data.author).toMatchObject({ "@type": "Person", name: "Toufik Ferhat", url: `${SITE}/me/`, sameAs: "https://github.com/Toufik98" });
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Toufik Ferhat" })).toHaveAttribute("href", data.author.url);
    expect(data.isBasedOn.length).toBeGreaterThan(0);
    // Rien d'autre que ce qu'on lit : la méthode porte le lien, le producteur et la licence de chaque source.
    if (await page.locator("main h1").count()) for (const source of data.isBasedOn) {
      const main = page.locator("main");
      await expect(main.locator(`a[href="${source.url}"]`).first()).toBeAttached();
      for (const words of [source.license.name, ...["producer", "provider", "publisher"].flatMap((role) => source[role]?.name ?? [])]) await expect(main).toContainText(words);
    }
  }
  expect(titles.size).toBe(4);
  expect(refused).toEqual([]);
});

test("une page introuvable n'est ni dans le plan ni proposée au partage", async ({ page }) => {
  expect((await page.goto("absente"))!.status()).toBe(404);
  await expect(page.locator('link[rel="canonical"], meta[property^="og:"], script[type="application/ld+json"]')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});
