import { defineConfig } from "@playwright/test";

/** Le serveur est celui de test.sh, chargé avec l'extrait de référence. */
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${process.env.PORT ?? 19400}/projects/musees-en-regard/`,
    locale: "fr-FR",
    timezoneId: "America/New_York",
    viewport: { width: 360, height: 640 },
  },
});
