# Contrat de l'API

Préfixe public : `/projects/musees-en-regard`. Schéma complet : `/api/openapi.json`. Les exemples sont de vraies réponses, sur les fichiers publiés le 28 décembre 2026 ; « … » marque une coupe.

## Règles communes

- **Entrées déclarées**, jamais « visiteurs ». Aucune réponse ne mesure un effet de la gratuité.
- Une année est toujours présente, même vide. `total`, `free`, `paid` et `free_share_pct` valent `null` hors de l'état `usable`. Un total à 0 dans le fichier devient `no_data` : ne jamais afficher « 0 entrée ».
- `ref` est l'`IDPatrimostat`, un texte de 7 caractères (`0810501`, `2A14201`). Un zéro initial perdu est rétabli : `810501` est accepté.
- Pourcentages et points ont une décimale. Les seuils (50 points, rapport de 2) sont testés avant l'arrondi.

| `state` | Sens | Affichage |
| --- | --- | --- |
| `usable` | une ligne, gratuit + payant = total | valeurs |
| `no_data` | aucune valeur ; `missing` dit laquelle des absences | cadre vide, « Sans donnée » |
| `inconsistent` | le détail manque ou ne fait pas le total | « Total incohérent avec le détail, non affiché » |
| `duplicate` | plusieurs lignes la même année | « Deux déclarations pour cette année, non affichées » |

**Absences** (`missing`, seulement si `no_data`) :

| `reason` | Dans le fichier |
| --- | --- |
| `published_zero` | total publié à 0 |
| `empty` | ligne présente, total vide |
| `no_row` | aucune ligne |

`missing.workbook` ajoute ce que dit le classeur 2001-2016, **pour 2014 à 2016 seulement** ; `null` ensuite, car le producteur ne donne plus de code :

| Code | Classeur | Années-musées servies |
| --- | --- | --- |
| `closed` | « F », fermé | 404 |
| `not_communicated` | « NC », non communiqué | 191 |
| `label_withdrawn` | « Retrait d'appellation » | 0 |
| `not_applicable` | « SO » | 3 |
| `number` | un nombre, que le fichier n'a pas repris | 38 |
| `zero`, `other` | 0, autre texte | 7, 0 |

- `closed` : écrire « Le classeur 2001-2016 porte le code F (fermé) », sans en faire l'explication de l'année vide. Rien pour les années suivantes.
- `label_withdrawn` ne sort jamais aujourd'hui : les deux musées qui portent ce code en 2014 sont absents du fichier. Le code reste prévu.

`missing.workbook_total` (depuis la 1.0.1) porte le nombre du classeur, entier ou `null` :

| Années-musées `number` | `workbook_total` |
| --- | --- |
| 27 sans `perimeter`, toutes `no_row` | l'entier du classeur |
| 11 avec un `perimeter` de rôle `linked` (10 prouvées, 1 probable) | `null` : ces entrées sont comptées, ou probablement, sur une autre ligne |

- `null` pour tous les autres codes, et après 2016. `null` aussi partout sur des données importées par la 1.0.0, jusqu'à l'import suivant.
- À citer seul : « Le classeur 2001-2016 indique 505 085 entrées ». L'année reste `no_data` : le nombre n'entre dans aucun total, écart, année commune ou musée comparable, ni dans le CSV téléchargé, où `workbook_code` vaut `number`.
- `linked_to` reste à dire à côté : la Crypte archéologique (`7510403`) et les Catacombes (`7511402`) sont rattachées à Carnavalet.

**Notes** d'une année (`notes`) :

| Code | Sens | Champ associé |
| --- | --- | --- |
| `free_zero` | gratuité à 0 : nulle ou non mesurée | |
| `share_break` | part gratuite à plus de 50 points de l'année utilisable précédente | `share_change_pts` |
| `perimeter` | d'autres lignes sont comptées avec ce musée, ou séparées de lui | `perimeter` |
| `identical_total` | même total qu'un autre musée de la ville | `identical_total_with` |

**Périmètre** (`perimeter`) : `level` vaut `proven` ou `probable` (écrire « probablement »). `change` : `grouping` (lignes ajoutées), `split` (lignes de nouveau séparées), `transfer` (tout le total vient d'une autre ligne). `role` : `main` pour le musée qui porte le total, `linked` pour celui dont les entrées changent de ligne. Les cas seulement possibles ne sont pas servis.

**Refus** : toujours `{"detail": {"code", "message", …}}`. L'interface traduit à partir de `code` ; `message` est en français, sauf celui d'`invalid_parameter`.

| HTTP | `code` | En plus |
| --- | --- | --- |
| 404 | `unknown_museum` | `unknown` : références inconnues. Dans une comparaison, l'autre musée reste lisible par sa fiche |
| 422 | `same_museum` | |
| 422 | `year_not_shared` | `parameter`, `shared_years` |
| 422 | `invalid_period` | |
| 422 | `unknown_filter` | `parameter` |
| 422 | `invalid_parameter` | `parameter` |
| 503 | `no_snapshot` | aucun import réussi |

```json
{"detail":{"code":"year_not_shared","message":"2022 n'est pas une année commune","parameter":"from","shared_years":[2014,2015,2016,2017,2018,2019,2020,2021,2023,2024]}}
```

**Cache** : 5 minutes puis `ETag`, sauf `/meta` (`no-cache`).

## `GET /health`

```json
{"status":"ok","version":"dev","data":{"snapshot":"20261231T135020315702Z","extracted_at":"2026-12-31T13:50:20+00:00","stale":false}}
```

`data` vaut `null` avant le premier import. `stale` devient vrai plus de 14 jours après la dernière vérification réussie.

## `GET /api/v1/meta`

```json
{"snapshot":"…","checked_at":"2026-12-31T13:45:45Z","stale":false,"sample":false,
 "files":{"attendance":{"published_at":"2026-12-28T18:03:48Z","fetched_at":"2026-12-31T13:45:45Z","checked_at":"2026-12-31T13:45:45Z","sha256":"b44aa862…","page":"https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1"},"catalogue":{…},"workbook":{…}},
 "years":[2014,…,2024],"museums":1246,"complete_museums":539,"rows":12292,
 "coverage":[…,{"year":2024,"rows":1040,"museums":1040,"usable":882,"no_data":156,"inconsistent":2,"duplicate":0,"in_catalogue":1035}],
 "findings":{"since_2019":{"from":2019,"to":2024,"museums":824,"lower":384,"lower_pct":46.6,"median_change_pct":2.3},
  "free_share":[…,{"year":2024,"museums":882,"entries_pct":40.6,"median_museum_pct":51.0,"all_free":147,"none_free":88}],
  "size":{"year":2024,"museums":882,"entries":71178992,"median_entries":14886.0,"under_10000":351,"top_10_pct":44.8,"under_10000_pct":2.2}},
 "regions":[{"name":"Auvergne-Rhône-Alpes","museums":138},…],"domains":[{"name":"Afrique","museums":123},…],
 "domain_corrections":[…,{"from":"Ethnonolgie","to":"Ethnologie"},…],
 "groupings":{"proven":16,"probable":10,"checked_through":2024,"to_review":0},
 "rules":{"share_break_pts":50,"size_ratio_max":2,"stale_after_days":14,"disrupted_years":[2020,2021]},
 "attribution":"Ministère de la Culture, Licence Ouverte"}
```

- `files.attendance.published_at` : date du crédit, « Fichier du … ». `checked_at` : « Dernière vérification réussie le … », celle de la fréquentation.
- `files.*.checked_at` : dernière vérification réussie de chaque source, même sans changement. Celle de `catalogue` ou de `workbook` n'avance pas quand la source est en panne et que sa copie est gardée. `fetched_at` est la date du téléchargement.
- `sample` : vrai si l'extrait figé est en service. L'interface doit alors le dire.
- `findings` est recalculé à chaque import. L'évolution du total national n'y est pas, exprès : elle mélange fréquentation et périmètre. Ne pas comparer `rows` ni `entries` d'une année à l'autre.
- `domain_corrections` : table à publier dans la méthode.
- `groupings.checked_through` : dernière année relue. Après elle, un changement de périmètre n'est pas signalé : le dire dans la méthode.

## `GET /api/v1/museums?q=&region=&domain=&complete=&offset=&limit=`

Le mur : les musées utilisables toutes les années d'abord, puis les autres, par ville puis par nom. `limit` : 60 par défaut, 200 au plus.

```json
{"total":1,"offset":0,"limit":60,"years":[2014,…,2024],"museums":[
 {"ref":"2903901","name":"musée de la pêche","file_name":null,"show_ref":false,"city":"Concarneau","region":"Bretagne",
  "domains":["Ethnologie","Histoire","Sciences de la nature","Technique et industrie"],"linked":false,"usable_years":11,
  "states":["usable",…],"totals":[35153,41661,34955,38817,38040,42480,22581,25290,36155,44851,42814],"free":[14897,…,18487]}]}
```

- `q` : début des mots du nom, de la ville ou de la référence, sans tenir compte des accents ni de la ponctuation (`peche concarneau`, `st malo`).
- `region`, `domain` : noms donnés par `/meta`, sans tenir compte des accents ni des majuscules. `complete` : `true` ou `false`.
- `states`, `totals` et `free` suivent l'ordre de `years`.
- Afficher toujours la ville, et la référence si `show_ref` est vrai (aujourd'hui les deux lignes de Rochefort, `1729904` et `1729905`). `file_name` non nul : « nommé {file_name} dans le fichier ».

## `GET /api/v1/museums/{ref}`

`7510508`, le cas le plus riche :

```json
{"ref":"7510508","name":"muséum national d'histoire naturelle","file_name":null,
 "names":[{"from":2014,"to":2021,"name":"Galerie d'Anatomie comparée et de Paléontologie (Muséum national d'histoire naturelle)","in_file":false},
          {"from":2022,"to":2024,"name":"muséum national d'histoire naturelle","in_file":true}],
 "show_ref":false,"city":"Paris","region":"Île-de-France","department":"Paris","domains":["Sciences de la nature"],
 "linked_to":null,"attached":[],"usable_years":11,"years":[…,
  {"year":2022,"state":"usable","total":1769189,"free":876155,"paid":893034,"free_share_pct":49.5,"share_change_pts":8.3,"missing":null,
   "notes":["perimeter"],"perimeter":[{"level":"probable","change":"grouping","role":"main","with":[
     {"ref":"7510502","name":"galerie de minéralogie et de géologie (muséum national d'histoire naturelle)","city":"Paris"},…]}],
   "identical_total_with":[]},…]}
```

Une année vide, Dinan (`2205001`) en 2015 :

```json
{"year":2015,"state":"no_data","total":null,"free":null,"paid":null,"free_share_pct":null,"share_change_pts":null,
 "missing":{"reason":"published_zero","workbook":"closed","workbook_total":null},"notes":[],"perimeter":[],"identical_total_with":[]}
```

- `names` couvre toutes les années : prendre le nom de l'année affichée.
- `linked_to` : musée de rattachement, `{"ref","name","city"}` ou `null`. Avertir : « Ses entrées y sont peut-être déjà comptées. » `attached` : références rattachées à celui-ci.
- `share_change_pts` compare à l'année utilisable précédente, parfois plusieurs années plus tôt (Dinan : 2019 comparé à 2014).

## `GET /api/v1/museums/{ref}/similar?limit=`

```json
{"ref":"2903901","criteria":{"shared_domains_min":1,"size_ratio_max":2,"size_year":"last_shared_year","linked_excluded":true,"sort":["shared_years","size_ratio"]},
 "total":177,"empty_because":null,"museums":[
 {"ref":"2923202","name":"musée départemental breton","city":"Quimper","show_ref":false,"shared_domains":["Ethnologie","Histoire"],
  "shared_years":11,"last_shared_year":2024,"total":42859,"own_total":42814,"size_ratio":1.0},…]}
```

- **Critère à expliquer** : « Au moins un domaine en commun, et des entrées entre la moitié et le double la dernière année commune. D'abord les musées qui partagent le plus d'années, puis les plus proches en taille. »
- Écartés : musées reliés à un autre, comptés ensemble une année, ou qui déclarent le même total la même année.
- `limit` : 12 par défaut, 50 au plus ; `total` compte tous les musées retenus.
- `empty_because` : `no_domain` (64 musées sans domaine connu), `no_usable_year` (91 musées), `no_match`. Le choix libre reste possible.

## `GET /api/v1/compare?a=&b=&from=&to=`

```json
{"a":{…fiche de 2903901…},"b":{…fiche de 5603401…},
 "shared_years":[2014,…,2024],"coverage":{"shared":11,"total":11},
 "evolution":{"from":2019,"to":2024,
  "a":{"total_from":42480,"total_to":42814,"total_change_pct":0.8,"free_share_from_pct":49.6,"free_share_to_pct":43.2,"free_share_change_pts":-6.4,"perimeter_changed":false},
  "b":{"total_from":36688,"total_to":34933,"total_change_pct":-4.8,"free_share_from_pct":16.7,"free_share_to_pct":14.8,"free_share_change_pts":-1.8,"perimeter_changed":false}},
 "comparability":{"year":2024,"size_ratio":1.23,"similar_size":true,"shared_domains":["Ethnologie"]},
 "identical_total_years":[],"warnings":[],"revision":"0aa4ab8bb94b",
 "poster":{"period":{"from":2014,"to":2024},"coverage":{"shared":11,"total":11},"file_date":"2026-12-28","checked_at":"2026-12-31T14:03:18Z",
  "attribution":"Ministère de la Culture, Licence Ouverte","link":"?a=2903901&b=5603401&y=2024&snap=0aa4ab8bb94b"}}
```

- `shared_years` : années utilisables **des deux côtés**. Une année utilisable d'un seul côté reste dans sa fiche.
- `evolution` : de 2019, ou de la première année commune, à la dernière. `from` et `to` choisissent d'autres années communes. `null` s'il y a moins de deux années communes.
- `perimeter_changed` : vrai si le périmètre a changé, ou probablement changé, entre les deux années. Le dire à côté du pourcentage, qui n'est alors pas une évolution de la fréquentation.
- `comparability` : `null` sans année commune. `size_ratio` divise le plus grand total par le plus petit.
- `warnings` : `no_shared_year`, `linked`, `identical_totals`, `different_size`, `no_shared_domain`, `perimeter`.
- `poster` : tout ce que l'affiche doit porter, en plus des noms, des villes et des années.
- `revision` : empreinte des deux fiches, sans `workbook_total` : les liens partagés avec la 1.0.0 restent valables. C'est elle qu'il faut mettre dans `snap=` : `snapshot` change à chaque import, même sans nouvelle donnée.

## `GET /api/v1/compare.csv?a=&b=`

UTF-8 avec BOM, une ligne par année et par musée, toutes les années comprises.

```csv
ref,name,city,year,shared,state,missing,workbook_code,total,free,paid,free_share_pct,share_change_pts,notes,perimeter,identical_total_with,source
2205001,musée de Dinan,Dinan,2014,true,usable,,,25355,7333,18022,28.9,,,,,"Ministère de la Culture, Licence Ouverte, fichier du 2026-12-28"
2205001,musée de Dinan,Dinan,2015,false,no_data,published_zero,closed,,,,,,,,,"Ministère de la Culture, Licence Ouverte, fichier du 2026-12-28"
```

`name` est celui de l'année. `notes` sépare ses codes par `|`. `perimeter` s'écrit `niveau:changement:rôle:références`, par exemple `probable:grouping:main:7510502+7510503+7511609`.
