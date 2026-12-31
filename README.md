# Musées en regard

Pour deux musées comparables, comment évoluent les entrées et la part d'entrées gratuites ?
Ce dépôt contient pour l'instant l'import et l'API ; l'interface reste à faire.

Les chiffres sont des entrées déclarées, pas des visiteurs différents. Ils ne montrent pas d'effet de la gratuité sur la fréquentation.

## Démarrer

Prérequis : Docker avec Compose.

```sh
cp .env.example .env
docker compose up -d --build --wait
docker compose run --rm -e SOURCE_URL=sample musees-en-regard-job-import   # fichiers du 28 décembre 2026, sans réseau
```

Sans `-e SOURCE_URL=sample`, l'import télécharge les trois fichiers officiels (5,5 Mo).
L'API répond sur http://localhost:19400/projects/musees-en-regard/api/v1/meta. Arrêter : `docker compose --profile jobs down`, avec `--volumes` pour effacer aussi les données.

## Tester

`./test.sh` construit l'image, lance ses tests, puis essaie deux imports, un import tué et un retour en arrière, sans contacter le producteur.
`./scan.sh` cherche ensuite des secrets et des failles connues.
La CI (`.github/workflows/ci.yml`) est écrite mais inactive ; son en-tête dit comment l'activer.

## Fonctionnement

- **Import** (`api/app/importer.py`) : téléchargement conditionnel par data.gouv.fr, contrôles, puis bascule du lien `current`. L'instantané n'est servi qu'une fois complet. Les deux derniers sont gardés, avec les sources réduites.
- **Règles** (`api/app/museums.py`) : états d'une année, périmètres, noms, comparaison. Calculs exacts, arrondis à la fin.
- **API** (`api/app/features.py`) : contrat et exemples dans [docs/api.md](docs/api.md).
- **Relectures** (`api/app/reviewed/`) : copies de `analyse/regroupements.csv` et `analyse/noms.csv`. Après une modification de l'analyse, les recopier ; `test.sh` refuse toute différence.

Rythme prévu : une fois par semaine ; les données sont annuelles. Un import est refusé si le fichier est incomplet, s'il perd plus de 1 % de ses lignes ou de ses années utilisables, ou plus de 5 % des lignes d'une année. Alors :

- l'instantané précédent reste servi, et `stale` passe à vrai dans `/health` 14 jours après la dernière vérification réussie ;
- l'erreur est écrite par la tâche d'import, avec ce qui a manqué ;
- si le producteur a retiré ces lignes volontairement, vérifier puis changer `MAX_LOSS_PERCENT`.

## Données et limites

Ministère de la Culture, Licence Ouverte : [fréquentation des Musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) et [Muséofile](https://www.data.gouv.fr/datasets/musees-de-france-base-museofile). Choix, mesures et biais : [docs/donnees.md](docs/donnees.md).

- Seulement les « Musées de France », de 2014 à 2024 : 1 246 musées, dont 539 utilisables sur les onze années.
- Un total à 0 est une absence de donnée. Rien n'est corrigé, estimé ni additionné.
- 26 changements de périmètre sont signalés, 16 prouvés et 10 probables. La liste peut être incomplète, et s'arrête à 2024.
- De Muséofile, seuls l'identifiant, la ville et les domaines sont gardés. Le reste, qui nomme des personnes, n'est jamais écrit.

## Restaurer

Relancer l'import suffit le plus souvent. Pour revenir à l'instantané précédent :

```sh
curl -s http://localhost:19400/projects/musees-en-regard/health      # noter data.snapshot
docker compose run --rm musees-en-regard-job-import python -m app.importer --restore
curl -s http://localhost:19400/projects/musees-en-regard/health      # data.snapshot a changé
```

La commande vérifie d'abord l'empreinte de chaque fichier. L'import suivant publie de nouveau les données du producteur.
