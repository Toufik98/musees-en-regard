# Musées en regard

[English](README.en.md)

Pour deux musées comparables, comment évoluent les entrées et la part d'entrées gratuites ?
Le site s'ouvre sur un cas réel, laisse choisir deux musées sur un mur de cadres, et en fait une affiche à imprimer.

Les chiffres sont des entrées déclarées, pas des visiteurs différents. Ils ne permettent pas de mesurer un effet de la gratuité sur la fréquentation.

## Démarrer

Prérequis : Docker avec Compose.

```sh
cp .env.example .env
docker compose up -d --build --wait
docker compose run --rm -e SOURCE_URL=sample musees-en-regard-job-import   # fichiers du 28 décembre 2026, sans réseau
```

Sans `-e SOURCE_URL=sample`, l'import télécharge les trois fichiers officiels (5,5 Mo).
Ouvrir http://localhost:19400/projects/musees-en-regard/ ; l'API répond sous `api/v1/`. Arrêter : `docker compose --profile jobs down`, avec `--volumes` pour effacer aussi les données.

## Tester

`./test.sh` construit les deux images, lance leurs tests, puis essaie deux imports, un import tué et un retour en arrière, sans contacter le producteur.
Avec Node 24 ou plus, `cd web && npm ci && npx playwright install chromium`, puis `E2E=1 ./test.sh` ajoute le parcours dans un navigateur.
`./scan.sh` cherche ensuite des secrets et des failles connues.
La CI (`.github/workflows/ci.yml`) lance ces deux contrôles sur chaque demande de fusion, puis publie et déploie après chaque fusion sur `main`.

## Fonctionnement

- **Import** (`api/app/importer.py`) : téléchargement conditionnel par data.gouv.fr, contrôles, puis bascule du lien `current`. L'instantané n'est servi qu'une fois complet. Les deux derniers sont gardés, avec les sources réduites.
- **Règles** (`api/app/museums.py`) : états d'une année, périmètres, noms, comparaison. Calculs exacts, arrondis à la fin.
- **API** (`api/app/features.py`) : contrat et exemples dans [docs/api.md](docs/api.md).
- **Interface** (`web/`) : TypeScript compilé par `tsc`, HTML et SVG, aucune bibliothèque dans le navigateur. `src/view.ts` écrit le HTML, `src/wall.ts` tient le mur, `src/app.ts` réagit.
- **Affiche** (`web/src/poster.ts`) : un SVG dessiné dans le navigateur, polices comprises, puis converti en PNG de 2480 x 3507 pixels ou imprimé. Rien n'est envoyé.
- **Première réponse** : le build l'écrit dans la page depuis deux réponses exactes de l'API, `web/reference/compare.json` et `meta.json`. `test.sh` compare la première à l'API ; quand le producteur révise ses fichiers, les remplacer ensemble.
- **Liens partagés et moteurs** : `web/share.ts` écrit les balises, les données structurées et `sitemap.xml`. `cd web && npm run apercu` redessine les deux images d'aperçu ; à relancer si le face-à-face ou son exemple change.
- **Relectures** (`api/app/reviewed/`) : copies de `analyse/regroupements.csv` et `analyse/noms.csv`. Après une modification de l'analyse, les recopier ; `test.sh` refuse toute différence.

Rythme prévu : une fois par semaine ; les données sont annuelles. Un import est refusé si le fichier de fréquentation est incomplet, s'il perd plus de 1 % de ses lignes ou de ses années utilisables, ou plus de 5 % des lignes d'une année. Alors :

- l'instantané précédent reste servi, et `stale` passe à vrai dans `/health` 14 jours après la dernière vérification réussie ;
- l'erreur est écrite par la tâche d'import, avec ce qui a manqué ;
- si le producteur a vraiment retiré ces lignes : voir [Prendre une source refusée](#prendre-une-source-refusée).

Muséofile (villes, domaines) ou le classeur 2001-2016 en panne n'arrête pas l'import : la copie en service est reprise avec ses dates, et la fréquentation avance. Le journal le dit, « source … du producteur inutilisable », et `last_checks` donne dans le bilan la dernière vérification réussie de chaque source. `stale` reste faux : c'est `files.*.checked_at`, dans `/api/v1/meta`, qui donne l'âge de chaque source. Sans copie intacte en service, l'import échoue.

Une copie est aussi gardée si le nouveau fichier, même bien formé, en a trop perdu : plus de 5 % des fiches, des villes ou des domaines de Muséofile, plus de 1 % des musées ou des valeurs du classeur. Les raisons de ces seuils sont dans `importer.py`.

### Prendre une source refusée

Un refus pour perte se répète à chaque import, jusqu'à ce que le producteur se corrige. S'il a vraiment changé, l'erreur ou le journal donne la commande, à lancer après avoir regardé le fichier :

```sh
docker compose run --rm musees-en-regard-job-import python -m app.importer --accept catalogue   # ou attendance, workbook
```

Elle ne vaut que pour cette source et cet import ; la source acceptée sert ensuite de référence. Un fichier illisible, incomplet ou sans aucune ligne reste refusé. Un seul import à la fois : pendant un autre, la commande s'arrête aussitôt sans rien changer, et il faut la relancer. Pour revenir en arrière : [Restaurer](#restaurer).

Limite : l'import voit ce qui manque, pas ce qui est faux. Des valeurs remplies mais fausses passent, comme une perte lente, sous 5 % des fiches à chaque import.

## Données et limites

Ministère de la Culture, Licence Ouverte : [fréquentation des Musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) et [Muséofile](https://www.data.gouv.fr/datasets/musees-de-france-base-museofile). Choix, mesures et biais : [docs/donnees.md](docs/donnees.md).

- Seulement les « Musées de France », de 2014 à 2024 : 1 246 musées, dont 539 utilisables sur les onze années.
- Un total à 0 est une absence de donnée. Rien n'est corrigé, estimé ni additionné.
- 26 changements de périmètre sont signalés, 16 prouvés et 10 probables. La liste peut être incomplète, et s'arrête à 2024.
- La page de méthode donne une évolution du total, « entre 4 et 5 % », calculée à la main pour 2019-2024. Elle disparaît d'elle-même quand la dernière année change.
- De Muséofile, seuls l'identifiant, la ville et les domaines sont gardés. Le reste, qui nomme des personnes, n'est jamais écrit.

Polices servies par le site : Bodoni Moda 6.0.1 et Work Sans 6.0.2, licence SIL Open Font 1.1 (`web/public/fonts/`).

## Restaurer

Relancer l'import suffit le plus souvent. Pour revenir à l'instantané précédent :

```sh
curl -s http://localhost:19400/projects/musees-en-regard/health      # noter data.snapshot
docker compose run --rm musees-en-regard-job-import python -m app.importer --restore
curl -s http://localhost:19400/projects/musees-en-regard/health      # data.snapshot a changé
```

La commande vérifie d'abord l'empreinte de chaque fichier. L'import suivant publie de nouveau les données du producteur.

Changer de version entre la 1.0.0 et la 1.0.1, dans un sens ou dans l'autre, ne demande ni import ni `--restore` : chacune lit les données de l'autre.

- Mise à jour vers la 1.0.1 : le nombre du classeur apparaît à l'import suivant.
- Retour à la 1.0.0 sur des données importées par la 1.0.1 : un lien partagé vers un musée qui a une année vide peut annoncer à tort des données révisées, jusqu'à l'import suivant ou `--restore`.
