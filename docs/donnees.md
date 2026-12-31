# Données de « Musées en regard »

Extraction du 31 décembre 2026. Tous les chiffres viennent de `analyse/resultats.json`, produit par :

```sh
uv run analyse/explorer.py               # requêtes conditionnelles (ETag), puis analyse
uv run analyse/explorer.py --hors-ligne  # rejoue sur les fichiers présents
uv run analyse/explorer.py --reference   # régénère aussi l'échantillon de contrôle
```

## Sources

Producteur : ministère de la Culture.

| Nom | URL | Ressource data.gouv.fr | Licence | Publié le | Octets | SHA-256 du fichier d'origine |
| --- | --- | --- | --- | --- | --- | --- |
| `museofile` | [fichier](https://ministere-culture.s3.sbg.io.cloud.ovh.net/POP/museofile.csv) | 5ccd6238-4fb0-4b2c-b14a-581909489320 | Licence Ouverte v2.0 (lov2) | Mon, 28 Dec 2026 02:02:27 GMT | 3368463 | `d89c3ccdb93dfe0c702343aa0ca27d48fc8418fbcddaa06007067e0fc3832505` |
| `frequentation` | [fichier](https://ministere-culture.s3.sbg.io.cloud.ovh.net/FREQ_MUSEES/ENTREES_ET_CATEGORIES_DE_PUBLIC.csv) | 7708e380-e7f8-4b56-936a-5d2a262d852d | Licence Ouverte (fr-lo) | Mon, 28 Dec 2026 18:03:48 GMT | 1726850 | `b44aa86207bccf9badd44b22b7b5a508e80bac597ffc23d8ce16e45492f430a6` |
| `historique` | [fichier](https://static.data.gouv.fr/resources/frequentation-des-musees-de-france-1/20250827-121955/frequentation-totale-mdf-2001-a-2016-data-def9.xlsx) | 4cf7f64a-a107-409b-afc9-06972425b1a5 | Licence Ouverte (fr-lo) | Tue, 20 Oct 2026 10:18:49 GMT | 429944 | `705f541f0853fa9404da3ff981b7bae3f3dccfccbd8b01a1607bfc6b8f41a19d` |

- Fiches : [Muséofile](https://www.data.gouv.fr/datasets/musees-de-france-base-museofile), [fréquentation](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1).
- Attribution à afficher : « Ministère de la Culture, Licence Ouverte », avec la date du fichier.
- **Données de personnes** : le script ne garde que 10 colonnes de Muséofile. Téléphone, adresse, site et textes libres, qui citent des artistes et des personnalités, sont écartés avant toute écriture sur le disque. Les coordonnées conservées sont celles des musées.

## La fiche ne décrit pas le fichier

| La fiche dit | Le fichier contient |
| --- | --- |
| Années 2001 à 2022 | CSV : **2014 à 2024**. Classeur Excel : 2001 à 2016. |
| Identifiant Muséofile à partir de 2019 | Présent dès 2014 dans le CSV. Absent du classeur. |
| Colonne « Note » avec F, NC et R | Aucune colonne « Note ». Les codes sont dans les cellules du classeur ; le CSV n'en a aucun. |
| Colonne « Observations » pour les cumuls | Remplacée par `lien_avec` dans le CSV. |

## Contenu

- **Grain** : une ligne par musée et par année. Clé `(IDPatrimostat, annee)` : 12292 lignes, 1246 musées, 2 doublons en 2021 (1305201 à l'identique, 7218102 avec 8 433 et 8 463).
- **Unité** : nombre d'entrées, pas de visiteurs distincts.
- **Muséofile** : 1215 musées, clé `Identifiant` unique, un seul sans coordonnées.
- Une référence a perdu son zéro initial : `810501` en 2022 est le musée Arthur Rimbaud, `0810501` les autres années. Compléter à 7 caractères.

| Année | Lignes | Utilisables | Sans donnée | Incohérentes | Doublons |
| --- | --- | --- | --- | --- | --- |
| 2014 | 1170 | 1004 | 165 | 1 | 0 |
| 2015 | 1133 | 982 | 151 | 0 | 0 |
| 2016 | 1118 | 996 | 122 | 0 | 0 |
| 2017 | 1107 | 993 | 104 | 10 | 0 |
| 2018 | 1152 | 1026 | 123 | 3 | 0 |
| 2019 | 1155 | 1015 | 139 | 1 | 0 |
| 2020 | 1100 | 944 | 152 | 4 | 0 |
| 2021 | 1157 | 988 | 165 | 0 | 4 |
| 2022 | 1103 | 958 | 145 | 0 | 0 |
| 2023 | 1057 | 908 | 149 | 0 | 0 |
| 2024 | 1040 | 882 | 156 | 2 | 0 |

## Points tranchés par la mesure

### Dernière année : 2024

1040 lignes, dont 882 utilisables. Rien pour 2025. La couverture baisse : 1 155 lignes en 2019. **Ne jamais comparer les totaux nationaux bruts d'une année à l'autre** ; comparer les mêmes musées.

### Un zéro ne veut pas forcément dire « aucune entrée »

Le CSV n'a pas de codes. Entre 2014 et 2016, les deux fichiers se recouvrent :

| Valeur du classeur | Musées x années | Absents du CSV | 0 dans le CSV | Positifs dans le CSV | Identiques |
| --- | --- | --- | --- | --- | --- |
| nombre | 2884 | 39 | 5 | 2840 | 2781 |
| F | 452 | 64 | 366 | 22 | 0 |
| NC | 299 | 165 | 32 | 102 | 0 |
| vide | 68 | 35 | 20 | 13 | 0 |
| 0 | 14 | 8 | 6 | 0 | 0 |
| SO | 4 | 4 | 0 | 0 | 0 |
| autre | 2 | 2 | 0 | 0 | 0 |

- Sur les 388 cas « F » (fermé) présents dans le CSV, 366 y valent 0. Un total à 0 devient donc « sans donnée ». Un 0 a au moins trois sens : musée fermé, pas de réponse, ou **entrées comptées sur une autre ligne** (voir « Regroupements »). Depuis 2017, il n'y a plus de code pour le dire.
- **`anneefermeture`**, dans le CSV, ne tranche pas non plus. De 2017 à 2024, 723 des 1 130 totaux à 0 portent une année de fermeture : 659 fois une année passée, 63 fois la même année, 1 fois une année à venir. Mais 208 lignes qui ont des entrées la portent aussi, l'année même ou après (Carnavalet : 2016, avec 8 187 entrées en 2017). C'est un indice de fermeture, pas la raison du 0.
- Sur 299 « NC » (non communiqué), 165 sont absents du CSV, 32 y valent 0 et 102 ont été complétés depuis. Le CSV est la version la plus à jour : le prendre en priorité dès 2014.
- `ferme` ne varie dans le temps que pour un musée. C'est l'état du musée, pas celui de l'année : 42 musées marqués fermés ont des entrées en 2014. Ne pas s'en servir pour qualifier une année.
- **Retrait d'appellation** : le code « R » n'existe nulle part. Le classeur l'écrit en toutes lettres 4 fois ; le CSV n'en garde pas trace.

### Jointure avec Muséofile

| Année | Musées | Avec identifiant | Retrouvés | Taux % |
| --- | --- | --- | --- | --- |
| 2014 | 1170 | 1168 | 1152 | 98,5 |
| 2015 | 1133 | 1131 | 1115 | 98,4 |
| 2016 | 1118 | 1116 | 1106 | 98,9 |
| 2017 | 1107 | 1105 | 1095 | 98,9 |
| 2018 | 1152 | 1150 | 1139 | 98,9 |
| 2019 | 1155 | 1153 | 1143 | 99,0 |
| 2020 | 1100 | 1098 | 1088 | 98,9 |
| 2021 | 1155 | 1153 | 1142 | 98,9 |
| 2022 | 1103 | 1101 | 1093 | 99,1 |
| 2023 | 1057 | 1055 | 1048 | 99,1 |
| 2024 | 1040 | 1038 | 1035 | 99,5 |

- 18 identifiants ne sont pas dans Muséofile, dont `M01216` (Troyes), sans doute mal saisi. Je ne l'ai pas corrigé.
- **13 identifiants Muséofile couvrent plusieurs musées** : `M5026`, le musée national de la Marine, en couvre 6. La clé du produit doit être `IDPatrimostat`, jamais l'identifiant Muséofile.

### Regroupements : des entrées changent de ligne

Un musée peut absorber les entrées d'autres lignes, puis les rendre. Son total bondit sans que le public ait changé. La liste complète est dans `analyse/regroupements.csv` : 35 cas, avec le niveau de preuve et les valeurs.

| Niveau | Cas | Règle |
| --- | --- | --- |
| Prouvé | 16 | Le total du CSV égale, à l'unité près, la somme des totaux du classeur pour le musée et les lignes à 0 ou absentes. 2014 à 2016 seulement. |
| Probable | 10 | Des lignes apparentées passent à 0 ou disparaissent l'année où le total du musée se rapproche de la somme (écart de moins de 28 %). Ou l'inverse : une séparation. |
| Possible | 9 | Même signe, mais la somme colle mal, deux musées revendiquent la même ligne, ou le cas a été rétrogradé après contrôle. |

« Apparentées » veut dire : reliées par `lien_avec`, même identifiant Muséofile, même nom, ou nom du musée cité entre parenthèses. L'écart tient compte de l'évolution médiane des musées cette année-là. **« Probable » n'est pas « vrai »** : la même règle, appliquée à des musées de taille voisine pris au hasard, donnerait 3 à 4 cas sur les 29 examinés.

**Prouvés** :

| Musée | Années | Lignes comptées avec lui |
| --- | --- | --- |
| Confluences, Lyon `6938603` | 2014, 2015, 2016 | `6938602` (ancien muséum) : tout le total vient de cette ligne |
| Arts décoratifs, Paris `7510102` | 2014, 2015, 2016 | `7510107` : tout le total |
| Arthur Rimbaud, Charleville `0810501` | 2014, 2015, 2016 | `0810502` Maison des Ailleurs |
| Beaux-arts, Angers `4900701` | 2015, 2016 | `4900704` Galerie David d'Angers |
| Légion étrangère, Aubagne `1300501` | 2015 | `1307901` Musée de l'Uniforme, Puyloubier |
| Monts d'Arrée `2903801` | 2016 | `2926101` Maison Cornec |
| Brière `4416801` | 2014 | `4417501` Musée du Chaume |
| Faïence, Sarreguemines `5763102` | 2016 | `5763101` Jardin d'Hiver |
| Vallauris `0615502` | 2014 | porte le nombre que le classeur donne à `0615501` ; raison inconnue |

**Probables**, 10 cas :

| Musée | Années | Lignes liées |
| --- | --- | --- |
| Muséum national d'histoire naturelle `7510508` | regroupé en 2022 | Grande Galerie de l'évolution, minéralogie, musée de l'Homme |
| Porte Dorée, Paris `7511202` | regroupé en 2018 | `7511201` Aquarium, `7511203` |
| Muséum de Besançon `2505607` | regroupé en 2016, séparé en 2017, regroupé en 2024 | musée comtois, et musée de la Résistance en 2024 |
| Soierie, Charlieu `4205202` | regroupé en 2018, séparé en 2023, regroupé en 2024 | `4205203` Musée hospitalier |
| Cognac `1610201` | regroupé en 2018, séparé en 2019 | `1610202` |

- **Besançon 2016** : l'écart à la somme n'est que de 1 %, mais il compare à 2015. Pour 2016, le classeur donne 189 166 entrées au muséum et 46 972 au musée comtois, soit 236 138. Le CSV en donne 270 064, donc 33 926 de plus : autre chose a été ajouté à la ligne.
- **Besançon 2024** : la hausse vaut deux fois les entrées des lignes liées. À garder avec réserve.

**Possibles**, 9 cas. « Témoin » : part des musées de taille voisine, sans lien connu, qui passeraient la même règle, mesurée par le contrôle indépendant.

| Musée | Année | Pourquoi seulement possible |
| --- | --- | --- |
| Cognac `1610202` | 2023 | `1610201` porte une fermeture en 2023, autre explication de son 0. Il revient en 2024 sans que `1610202` redescende. |
| Besançon `2505607` | 2015 | Témoin de 33 %. Aucun des deux fichiers n'indique de regroupement en 2014. |
| Charlieu `4205202` | 2020 | Témoin de 26 %, année de fermetures sanitaires, petits nombres. |
| Champlitte `7012201` | 2024 | Le musée montait déjà (11 215, 16 557, 20 421). |
| Porte Dorée `7511201` | 2015 | Témoin de 30 %, baisse près de trois fois plus grande que la ligne liée. |
| Charlieu `4205202` | 2021 | Écart à la somme de 66 %. |
| Rouen, Antiquités `7654004` | 2019 | Écart à la somme de 36 % ; mais témoin de 2 % seulement. |
| Marine, Rochefort `1729904` et Paris `7511618` | 2016 | Les deux musées revendiquent la même ligne, `1729905`. |

Notes :


- Jusqu'en 2021, la ligne `7510508` ne compte que la **Galerie d'Anatomie comparée et de Paléontologie**, d'après le classeur. Le CSV lui donne le nom du Muséum entier pour toutes les années. À partir de 2022, garder le nom du CSV, avec l'avertissement de périmètre.
- `lien_avec` relie 17 à 29 lignes par an à un musée de rattachement. En 2024, 15 sur 29 sont sans donnée et 14 ont leurs propres entrées. Un lien ne prouve donc pas un cumul. Huit lignes liées n'ont jamais eu de donnée : leurs entrées sont peut-être comptées ailleurs, le fichier ne permet pas de le savoir.
- **Dans le produit** : ne pas additionner, exclure les musées liés de la comparaison par défaut, et avertir sur l'année du changement : « Le périmètre compté a changé (ou probablement changé) cette année-là. »
- **Limite** : j'ai aussi cherché des regroupements sans aucun lien ni nom commun. La recherche trouvait surtout des coïncidences ; je ne les livre pas. La liste n'est donc pas forcément complète.

### Noms trompeurs

En 2024, 44 noms sont portés par plusieurs lignes (223 lignes), dont 5 dans la même ville. Trois lignes s'appellent « musée Carnavalet - histoire de Paris ». Le classeur donne leur vrai nom :

| Référence | Nom dans le classeur | Entrées en 2024 |
| --- | --- | --- |
| `7510307` | Musée Carnavalet | 874 743 |
| `7510403` | Crypte archéologique du parvis Notre-Dame | 142 103 |
| `7511402` | Les Catacombes | 607 730 |

**Règle** : relire toute ligne que le classeur nomme autrement et qui porte le même nom qu'une autre de la même ville, ou qu'une ligne reliée de n'importe quelle ville (`lien_avec` ou fiche Muséofile commune). Vingt-deux lignes sont dans ce cas. Quatorze prennent le nom du classeur :

| Référence | Ville | Nom affiché |
| --- | --- | --- |
| `7510403` | Paris | Crypte archéologique du parvis Notre-Dame |
| `7511402` | Paris | Les Catacombes |
| `7511201` | Paris | Aquarium tropical (Établissement public de la Porte Dorée) |
| `7511203` | Paris | Établissement public de la Porte Dorée, sans autre précision |
| `1610202` | Cognac | Musée des Arts du Cognac |
| `3018907` | Nîmes | Musée des Cultures Taurines |
| `4900704` | Angers | Galerie David d'Angers |
| `5763101` | Sarreguemines | Jardin d'Hiver, Musée de la Faïence |
| `6938602` | Lyon | Muséum d'histoire naturelle - Musée des Confluences – Musée Guimet |
| `1038702` | Troyes | Musée historique de Troyes et de la Champagne |
| `1307901` | Puyloubier | Musée de l'Uniforme - Musée de la Légion étrangère |
| `2926101` | Saint-Rivoal | Écomusée des monts d'Arrée - Maison Cornec |
| `4417501` | Saint-Lyphard | Musée du Chaume, Kerhinet (Parc naturel régional de Brière) |
| `9204802` | Meudon | Musée-Atelier Rodin |

Huit gardent le nom du CSV. Sept sont des lignes de rattachement : `7511202`, `1610201`, `4900701`, `5763102`, `2903801`, `7510703` et `1038703`. La huitième est `8313704`, le musée national de la marine à Toulon, que sa ville distingue. `1038703` s'appelle « Musée de la Bonneterie » dans le classeur ; la date du changement de nom est inconnue.

- **Reste ambigu** : à Rochefort, `1729904` et `1729905` portent le même nom, et `1729905` n'est pas dans le classeur. Afficher la référence.

`analyse/noms.csv` donne les noms de ces lignes et de celles du Muséum, avec les années où ils valent, la décision et la source. Pour la Crypte et les Catacombes, les sites officiels confirment que ces lieux sont distincts ; le lien entre code et lieu vient du classeur.

Ne jamais afficher le nom seul : ajouter la ville, et la référence si la ville ne suffit pas.

### Totaux identiques

Deux couples de musées de la même ville ont le même total, le même payant et le même gratuit la même année : Port-Louis (`5618101` et `5618102`, en 2014, 2015 et 2022) et Vallauris (`0615501` et `0615502`, en 2015 et 2016). Billet ou comptage commun, peut-être ; le fichier ne le dit pas. Ne pas les additionner ni les comparer entre eux.

### Gratuit + payant = total

La somme est exacte pour 10700 des 10721 totaux positifs. Elle est fausse dans 19 cas : le total vaut exactement le double dans 17, le quadruple dans 2. Probable erreur de calcul à la source. Ne pas corriger, signaler. Deux autres lignes ont un détail incomplet.

Une gratuité à 0 est ambiguë : 544 lignes utilisables sur 10696 n'en déclarent aucune, dont 88 en 2024. Le fichier ne dit pas si elle est nulle ou non mesurée.

La part gratuite change de plus de 50 points dans 386 passages sur 9541 entre deux années utilisables, dont 55 à l'arrivée en 2024. Avertir, sans corriger ni parler d'inversion : « La part gratuite change de plus de 50 points par rapport à l'année précédente disponible. Ces chiffres ne disent pas pourquoi. » Garder un message séparé pour une gratuité à 0.

## Trois constats

### 1. Le musée médian est proche de 2019, et près d'un musée sur deux est en dessous

Sur les **824 musées** renseignés en 2019 et en 2024, 384 (46,6 %) ont moins d'entrées en 2024. Le musée médian est à +2,3 %.

**Ne pas mettre en avant le total, à +7,9 %** : une partie de la hausse vient de changements de périmètre.

- Les galeries du Muséum avaient leurs propres lignes jusqu'en 2021. En les ajoutant, 2019 vaut 1 495 167 entrées au lieu de 372 831, et la hausse totale tombe à environ 6 %.
- Carnavalet compte 7 870 entrées en 2019, contre 874 743 en 2024 ; le fichier donne 2016 comme année de fermeture. Sans lui, la hausse est **entre 4 et 5 %**.

**Le résultat dépend du périmètre choisi** : de 4,5 à 4,7 % selon les autres lignes regroupées que l'on corrige. Écrire « entre 4 et 5 % », sans dixième.

Le musée médian et la part en baisse ne bougent pas avec ces corrections. Pour le Muséum, le calcul ajoute aussi la galerie de botanique `7510507` (10 510 entrées en 2019), sans nom dans le CSV et sans donnée depuis 2020.

```sql
with paires as (
  select a.ref, a.total as t2019, b.total as t2024 from entrees a join entrees b on a.ref = b.ref
  where a.annee = 2019 and b.annee = 2024 and a.etat = 'utilisable' and b.etat = 'utilisable'
)
select count(*) as musees, count(*) filter (where t2024 >= t2019) as au_moins_autant_qu_en_2019, round(100.0 * au_moins_autant_qu_en_2019 / musees, 1) as pct,
       round(100.0 * (sum(t2024) / sum(t2019) - 1), 1) as evolution_du_total_pct, round(100.0 * median(t2024 / t2019 - 1), 1) as evolution_du_musee_median_pct
from paires
```

**Question utilisateur** : comment les entrées déclarées par ce musée ont-elles changé depuis 2019, et celles d'un musée comparable ?

### 2. La part gratuite nationale décrit surtout les grands musées

En 2024, **40,6 %** des entrées sont gratuites, mais le musée médian est à **51,0 %**. Dénominateur : 882 musées utilisables. Ces chiffres ne disent pas que la gratuité attire ou éloigne des visiteurs.

| Année | Musées | Part des entrées % | Musée médian % | 100 % gratuits | Gratuité à 0 |
| --- | --- | --- | --- | --- | --- |
| 2014 | 1004 | 43,8 | 53,0 | 166 | 48 |
| 2015 | 982 | 42,2 | 54,5 | 140 | 42 |
| 2016 | 996 | 43,6 | 55,3 | 137 | 28 |
| 2017 | 993 | 41,4 | 54,5 | 152 | 27 |
| 2018 | 1026 | 43,0 | 54,6 | 166 | 31 |
| 2019 | 1015 | 42,9 | 53,3 | 167 | 31 |
| 2020 | 944 | 46,9 | 51,0 | 168 | 54 |
| 2021 | 988 | 47,9 | 53,5 | 177 | 42 |
| 2022 | 958 | 45,5 | 50,4 | 169 | 87 |
| 2023 | 908 | 45,1 | 52,4 | 141 | 66 |
| 2024 | 882 | 40,6 | 51,0 | 147 | 88 |

```sql
select annee, count(*) as musees, round(100.0 * sum(gratuit) / sum(total), 1) as part_gratuite_des_entrees_pct,
       round(100.0 * median(gratuit / total), 1) as part_gratuite_du_musee_median_pct,
       count(*) filter (where payant = 0) as musees_100_pct_gratuits, count(*) filter (where gratuit = 0) as musees_sans_entree_gratuite_declaree
from entrees where etat = 'utilisable' group by annee order by annee
```

**Question utilisateur** : la part d'entrées gratuites de ce musée est-elle haute ou basse parmi ceux de sa taille ?

### 3. Dix musées concentrent une grande part des entrées

En 2024, les dix premiers musées font **44,8 %** des 71 millions d'entrées. À l'autre bout, 351 musées sur 882 reçoivent moins de 10 000 entrées et en font 2,2 %. Le musée médian en reçoit 14 886.

```sql
with c as (select total, row_number() over (order by total desc) as rang from entrees where annee = 2024 and etat = 'utilisable')
select count(*) as musees, sum(total) as entrees, median(total) as entrees_du_musee_median, count(*) filter (where total < 10000) as moins_de_10000,
       round(100.0 * sum(total) filter (where rang <= 10) / sum(total), 1) as part_des_10_premiers_pct,
       round(100.0 * sum(total) filter (where total < 10000) / sum(total), 1) as part_des_moins_de_10000_pct
from c
```

**Question utilisateur** : à quels musées de taille voisine puis-je comparer celui-ci sans être écrasé par le Louvre ?

La table `entrees` de ces requêtes est définie par `VUE` dans `analyse/explorer.py`.

## Biais et limites

- Seuls les « Musées de France » figurent ici, pas tous les musées.
- Données déclarées. Les absents ne sont pas tirés au hasard : fermés, petits ou sans réponse.
- 2020 et 2021 sont marquées par les fermetures sanitaires.
- Une hausse ou une baisse peut venir de travaux, d'une réouverture ou d'un regroupement. Ne pas écrire qu'un musée « a retrouvé » ou « perdu » son public.
- Ne pas écrire « visiteurs », « aucun visiteur » ou « fermé » devant un 0, « les musées français », ni « la gratuité attire ».
- Deux musées n'ont aucun nom dans le CSV : le Centre Pompidou-Metz (`5746303`) et le Louvre-Lens (`6249801`). Le produit prend celui du classeur (« Centre Pompidou de Metz », « Louvre-Lens »).
- Les changements de périmètre ne sont relus que jusqu'en 2024. Une année plus récente serait servie sans cet avertissement tant que l'analyse n'est pas refaite.
- Les catégories de public (scolaires, 18-25 ans) sont trop incomplètes : les 18-25 ans manquent sur 7090 lignes sur 12 292.

## Recommandation

- **Périmètre** : le CSV, de 2014 à 2024. Proposer d'abord les 539 musées utilisables sur les 11 années, puis les autres avec leurs trous visibles. Laisser 2001-2013 pour plus tard : il faudrait raccorder les codes du classeur.
- **Musées comparables** : même ordre de grandeur d'entrées et même domaine Muséofile. Ne pas proposer par défaut les musées liés par `lien_avec`.
- **Stockage** : un fichier unique. Mesuré : 139 Ko en Parquet pour 12292 lignes. Assez léger pour être servi en statique, sans base de données.
- **Rythme** : vérification hebdomadaire par ETag (réponse 304 vérifiée sur les trois fichiers). La fréquentation est annoncée comme annuelle, Muséofile comme hebdomadaire.
- **Quotas** : je n'en ai trouvé aucun sur les fiches pour ces fichiers.
