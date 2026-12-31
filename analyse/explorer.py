# /// script
# requires-python = ">=3.12"
# dependencies = ["duckdb==2.0.1", "openpyxl==3.1.5"]
# ///
"""Exploration reproductible des données de « Musées en regard ».

    uv run analyse/explorer.py                télécharge les versions nouvelles (ETag), puis analyse
    uv run analyse/explorer.py --hors-ligne   analyse les fichiers déjà présents
    uv run analyse/explorer.py --reference    régénère aussi analyse/reference/

Muséofile est réduit dès la réception : téléphone, adresse et textes libres (qui nomment des personnes) ne sont pas écrits sur le disque.
Écrit analyse/resultats.json, analyse/regroupements.csv, analyse/noms.csv et data/derive/. Aucun résultat n'est saisi à la main.
"""
import argparse, csv, datetime as dt, hashlib, io, itertools, json, math, pathlib, random, re, statistics, urllib.error, urllib.request

import duckdb, openpyxl

RACINE = pathlib.Path(__file__).resolve().parent.parent
BRUT, DERIVE, TMP, REF = RACINE / "data/raw", RACINE / "data/derive", RACINE / "data/tmp", RACINE / "analyse/reference"
MANIFESTE = BRUT / "manifeste.json"
AGENT = {"User-Agent": "exploration-donnees-ouvertes/1.0"}
MAXI = 20_000_000
S3 = "https://ministere-culture.s3.sbg.io.cloud.ovh.net"
SOURCES = {
    "museofile": {"url": f"{S3}/POP/museofile.csv", "ressource_data_gouv": "5ccd6238-4fb0-4b2c-b14a-581909489320", "licence": "Licence Ouverte v2.0 (lov2)",
                  "fiche_data_gouv": "https://www.data.gouv.fr/datasets/musees-de-france-base-museofile"},
    "frequentation": {"url": f"{S3}/FREQ_MUSEES/ENTREES_ET_CATEGORIES_DE_PUBLIC.csv", "ressource_data_gouv": "7708e380-e7f8-4b56-936a-5d2a262d852d", "licence": "Licence Ouverte (fr-lo)",
                      "fiche_data_gouv": "https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1"},
    "historique": {"url": "https://static.data.gouv.fr/resources/frequentation-des-musees-de-france-1/20250827-121955/frequentation-totale-mdf-2001-a-2016-data-def9.xlsx",
                   "ressource_data_gouv": "4cf7f64a-a107-409b-afc9-06972425b1a5", "licence": "Licence Ouverte (fr-lo)", "fiche_data_gouv": "https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1"},
}
GARDEES = ["Identifiant", "Nom_officiel", "Ville", "Departement", "Region", "Categorie", "Domaine_thematique", "Date_de_mise_a_jour", "Coordonnees", "Date_arrete_attribution_appellation"]
NOMS = "historique_noms.csv"
GALERIE_SANS_NOM = ("7510508", "7510507")  # galerie de botanique du Muséum : nommée dans le classeur, sans nom dans le CSV, plus de donnée depuis 2020
FICHIERS = {"museofile": "museofile_reduit.csv", "frequentation": "frequentation.csv", "historique": "historique.csv"}
# La règle générale les dit probables ; jugés trop fragiles après contrôle indépendant. « Témoin » : part des musées de taille voisine, sans lien, qui passeraient la même règle.
RETROGRADES = {
    ("1610202", 2023): "l'autre ligne porte une fermeture en 2023, et ce musée ne redescend pas quand elle revient en 2024",
    ("2505607", 2015): "témoin de 33 %, et aucun des deux fichiers n'indique de regroupement en 2014",
    ("4205202", 2020): "témoin de 26 %, année de fermetures sanitaires, petits nombres",
    ("7012201", 2024): "le musée montait déjà (11 215, 16 557, 20 421), et la hausse ne vaut que 63 à 68 % des entrées liées",
    ("7511201", 2015): "témoin de 30 %, baisse près de trois fois plus grande que la ligne liée",
}
# Le CSV applique le nom actuel, souvent celui du musée de rattachement, à toutes les lignes et à toutes les années.
# Sont relues ici toutes les lignes que le classeur 2001-2016 nomme autrement et qui portent le même nom qu'une autre de la même ville,
# ou qu'une ligne reliée (lien_avec ou fiche Muséofile commune) de n'importe quelle ville.
CLASSEUR = "classeur 2001-2016 : « {} »"
NOMS_A_AFFICHER = [  # référence, première année, dernière année, nom, décision, source
    ("7510403", 2014, 2024, "Crypte archéologique du parvis Notre-Dame", "remplacé", CLASSEUR.format("Crypte Archéologique du Parvis Notre-Dame")),
    ("7511402", 2014, 2024, "Les Catacombes", "remplacé", CLASSEUR.format("Les Catacombes")),
    ("7510507", 2014, 2020, "Galerie de Botanique (Muséum national d'histoire naturelle)", "remplacé", CLASSEUR.format("Galerie de Botanique (Muséum National National d'Histoire Naturelle)")),
    ("7510508", 2014, 2021, "Galerie d'Anatomie comparée et de Paléontologie (Muséum national d'histoire naturelle)", "remplacé", CLASSEUR.format("Galerie d'Anatomie Comparée et de Paléontologie (Muséum d'Histoire Naturelle)")),
    ("7510508", 2022, 2024, "muséum national d'histoire naturelle", "gardé", "CSV : galeries probablement regroupées depuis 2022"),
    ("7511201", 2014, 2024, "Aquarium tropical (Établissement public de la Porte Dorée)", "remplacé", CLASSEUR.format("Etablissement public de la Porte Dorée - Aquarium Tropical")),
    ("7511203", 2014, 2024, "Établissement public de la Porte Dorée", "remplacé", CLASSEUR.format("Etablissement Public de la Porte Dorée")),
    ("7511202", 2014, 2024, "musée national de l'histoire et des cultures de l'immigration", "gardé", CLASSEUR.format("Établissement Public de la Porte Dorée - Musée de l’Histoire de l’Immigration") + ", même lieu"),
    ("1610202", 2014, 2024, "Musée des Arts du Cognac", "remplacé", CLASSEUR.format("Musée des Arts du Cognac")),
    ("1610201", 2014, 2024, "musée municipal du Cognac", "gardé", CLASSEUR.format("Musée Municipal de Cognac") + ", même lieu"),
    ("3018907", 2014, 2024, "Musée des Cultures Taurines", "remplacé", CLASSEUR.format("Musée des Cultures Taurines")),
    ("4900704", 2014, 2024, "Galerie David d'Angers", "remplacé", CLASSEUR.format("Galerie David d'Angers")),
    ("4900701", 2014, 2024, "musée des beaux-arts et galerie David-d'Angers", "gardé", CLASSEUR.format("Musée des Beaux-Arts") + " ; ligne de rattachement, galerie comptée avec elle en 2015 et 2016"),
    ("5763101", 2014, 2024, "Jardin d'Hiver, Musée de la Faïence", "remplacé", CLASSEUR.format("Jardin d'Hiver, Musée de La Faïence")),
    ("5763102", 2014, 2024, "musée de la faïence et des techniques faïencières", "gardé", CLASSEUR.format("Moulin de la Blies - Musée des Techniques Faïencières") + " ; ligne de rattachement, Jardin d'Hiver compté avec elle en 2016"),
    ("6938602", 2014, 2024, "Muséum d'histoire naturelle - Musée des Confluences – Musée Guimet", "remplacé", CLASSEUR.format("Muséum d'histoire naturelle - Musée des Confluences – Musée Guimet")),
    ("1038702", 2014, 2024, "Musée historique de Troyes et de la Champagne", "remplacé", CLASSEUR.format("Musée Historique de Troyes et de la Champagne")),
    ("1038703", 2014, 2024, "musée de la Renaissance en Champagne", "gardé", CLASSEUR.format("Musée de la Bonneterie") + " ; ligne de rattachement, date du changement de nom inconnue"),
    ("1307901", 2014, 2024, "Musée de l'Uniforme - Musée de la Légion étrangère", "remplacé", CLASSEUR.format("Musée de l'Uniforme - Musée de la Légion Etrangère")),
    ("2926101", 2014, 2024, "Écomusée des monts d'Arrée - Maison Cornec", "remplacé", CLASSEUR.format("Ecomusée des Monts d'Arrée - Maison Cornec")),
    ("2903801", 2014, 2024, "écomusée des monts d'Arrée", "gardé", CLASSEUR.format("Ecomusée des Monts d'Arrée - Moulins de Kerouat") + " ; ligne de rattachement, Maison Cornec comptée avec elle en 2016"),
    ("4417501", 2014, 2024, "Musée du Chaume, Kerhinet (Parc naturel régional de Brière)", "remplacé", CLASSEUR.format("Musée du Chaume/Kerhinet - PNR Brière")),
    ("9204802", 2014, 2024, "Musée-Atelier Rodin", "remplacé", CLASSEUR.format("Musée - Atelier Rodin")),
    ("7510703", 2014, 2024, "musée Rodin", "gardé", CLASSEUR.format("Musée National Auguste Rodin") + ", même lieu"),
    ("8313704", 2014, 2024, "musée national de la marine", "gardé", CLASSEUR.format("Musée National de la Marine de Toulon") + ", même musée, la ville le distingue"),
]
CAS_REFERENCE = ["1729904", "1729905", "2901902", "5618101", "7511618", "8313704", "7218102", "1305201", "1038703", "1038704", "2614601", "2505605", "7101404", "2716501"]


def reduire_museofile(b):
    """Ne conserve que les colonnes utiles à la jointure et au choix d'un musée."""
    s = io.StringIO()
    L = list(csv.DictReader(io.StringIO(b.decode("utf-8-sig")), delimiter="|"))
    w = csv.DictWriter(s, GARDEES, extrasaction="ignore", lineterminator="\n")
    w.writeheader(); w.writerows(L)
    return s.getvalue().encode()


def aplatir_historique(b):
    """Trois feuilles larges (totale, gratuite, payante) -> une ligne par mesure, musée et année ; codes gardés tels quels."""
    s = io.StringIO()
    w = csv.writer(s, lineterminator="\n")
    w.writerow(["mesure", "ref", "annee", "valeur"])
    classeur = openpyxl.load_workbook(io.BytesIO(b), read_only=True)
    with open(BRUT / NOMS, "w", newline="", encoding="utf-8") as h:  # noms d'époque : le CSV récent applique le nom actuel à toutes les années
        csv.writer(h, lineterminator="\n").writerows([["ref", "nom"]] + sorted([str(x[0]).zfill(7), x[2]] for x in itertools.islice(classeur.worksheets[0].iter_rows(values_only=True), 1, None) if x[0] is not None))
    for f in classeur:
        L = f.iter_rows(values_only=True)
        tete = [str(x) for x in next(L)]
        annees = [(i, x) for i, x in enumerate(tete) if re.fullmatch(r"20\d\d", x)]
        mesure = f.title.split()[-1].lower()
        for r in L:
            if r[0] is not None:
                w.writerows([mesure, r[0], a, "" if r[i] is None else str(r[i]).strip()] for i, a in annees)
    return s.getvalue().encode()


def acquerir(nom, manifeste):
    ancien = manifeste.get(nom)
    e = AGENT | ({"If-None-Match": ancien["etag"]} if ancien and (BRUT / ancien["fichier"]).exists() and (nom != "historique" or (BRUT / NOMS).exists()) else {})
    try:
        with urllib.request.urlopen(urllib.request.Request(SOURCES[nom]["url"], headers=e), timeout=120) as r:
            b, h = r.read(MAXI + 1), r.headers
    except urllib.error.HTTPError as x:
        if x.code == 304:
            print(nom, "inchangé (304)"); return
        raise
    if len(b) > MAXI:
        raise SystemExit(f"{nom} : dépasse la borne de {MAXI} octets")
    utile = {"museofile": reduire_museofile, "historique": aplatir_historique}.get(nom, lambda x: x)(b)
    (BRUT / FICHIERS[nom]).write_bytes(utile)
    manifeste[nom] = {**SOURCES[nom], "producteur": "Ministère de la Culture", "extrait_le": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"), "etag": h.get("ETag"), "publie_le": h.get("Last-Modified"),
                      "octets_origine": len(b), "sha256_origine": hashlib.sha256(b).hexdigest(), "fichier": FICHIERS[nom], "sha256_fichier": hashlib.sha256(utile).hexdigest()}
    MANIFESTE.write_text(json.dumps(manifeste, ensure_ascii=False, indent=1))
    print(nom, "téléchargé", len(b))


# ---------------------------------------------------------------- requêtes publiées avec leurs résultats
VUE = """create table entrees as  -- une ligne par musée et année ; un total à 0 est une absence de donnée, pas une fréquentation nulle
select lpad(IDPatrimostat, 7, '0') as ref, nullif(IDMuseofile,'') as museofile, nom_du_musee as nom, ville, region, departement, ferme, lpad(nullif(lien_avec,''), 7, '0') as lien_avec, annee::int as annee,
       payant::bigint as payant, gratuit::bigint as gratuit, total::bigint as total,
       case when total is null or total::bigint = 0 then 'sans donnée'
            when payant is null or gratuit is null or payant::bigint + gratuit::bigint <> total::bigint then 'incohérent'
            when count(*) over (partition by lpad(IDPatrimostat, 7, '0'), annee) > 1 then 'doublon' else 'utilisable' end as etat
from read_csv('{f}', delim=';', header=true, all_varchar=true)"""
CONSTAT_1 = """
with paires as (
  select a.ref, a.total as t2019, b.total as t2024 from entrees a join entrees b on a.ref = b.ref
  where a.annee = 2019 and b.annee = 2024 and a.etat = 'utilisable' and b.etat = 'utilisable'
)
select count(*) as musees, count(*) filter (where t2024 >= t2019) as au_moins_autant_qu_en_2019, round(100.0 * au_moins_autant_qu_en_2019 / musees, 1) as pct,
       round(100.0 * (sum(t2024) / sum(t2019) - 1), 1) as evolution_du_total_pct, round(100.0 * median(t2024 / t2019 - 1), 1) as evolution_du_musee_median_pct
from paires"""
CONSTAT_2 = """
select annee, count(*) as musees, round(100.0 * sum(gratuit) / sum(total), 1) as part_gratuite_des_entrees_pct,
       round(100.0 * median(gratuit / total), 1) as part_gratuite_du_musee_median_pct,
       count(*) filter (where payant = 0) as musees_100_pct_gratuits, count(*) filter (where gratuit = 0) as musees_sans_entree_gratuite_declaree
from entrees where etat = 'utilisable' group by annee order by annee"""
CONSTAT_3 = """
with c as (select total, row_number() over (order by total desc) as rang from entrees where annee = 2024 and etat = 'utilisable')
select count(*) as musees, sum(total) as entrees, median(total) as entrees_du_musee_median, count(*) filter (where total < 10000) as moins_de_10000,
       round(100.0 * sum(total) filter (where rang <= 10) / sum(total), 1) as part_des_10_premiers_pct,
       round(100.0 * sum(total) filter (where total < 10000) / sum(total), 1) as part_des_moins_de_10000_pct
from c"""


def requetes(c):
    def lignes(sql):
        r = c.execute(sql)
        cols = [d[0] for d in r.description]
        return [dict(zip(cols, x)) for x in r.fetchall()]
    return lignes, lambda sql: lignes(sql)[0]


def charger(c, d):
    c.execute(VUE.format(f=d / "frequentation.csv"))
    c.execute(f"create table brut as select * from read_csv('{d / 'frequentation.csv'}', delim=';', header=true, all_varchar=true)")
    c.execute(f"create table museofile as select * from read_csv('{d / 'museofile_reduit.csv'}', header=true, all_varchar=true, delim=',', quote='\"', escape='\"')")
    c.execute(f"create table historique as select mesure, ref, annee::int as annee, nullif(valeur,'') as valeur, try_cast(valeur as bigint) as nombre from read_csv('{d / 'historique.csv'}', header=true, all_varchar=true, delim=',', quote='\"', escape='\"')")


JOINTURE = """select e.annee, count(distinct e.ref) as musees, count(distinct e.ref) filter (where e.museofile is not null) as avec_identifiant,
    count(distinct e.ref) filter (where m.Identifiant is not null) as retrouves, round(100.0*retrouves/musees,1) as taux_pct
    from entrees e left join museofile m on m.Identifiant=e.museofile group by e.annee order by e.annee"""


def analyser(c):
    lignes, un = requetes(c)
    R = {"schema": {t: lignes(f"select column_name as colonne, column_type as type from (describe {t})") for t in ("brut", "museofile", "historique")},
         "grain": "frequentation : une ligne par musée (IDPatrimostat) et par année ; museofile : une ligne par musée (Identifiant)"}
    R["volumes"] = {"frequentation": un("select count(*) as lignes, count(distinct ref) as musees, count(distinct museofile) as identifiants_museofile, count(distinct (ref,annee)) as cles, min(annee) as debut, max(annee) as fin from entrees"),
                    "museofile": un("select count(*) as lignes, count(distinct Identifiant) as cles, count(*)-count(Coordonnees) as sans_coordonnees, max(Date_de_mise_a_jour) as derniere_mise_a_jour from museofile"),
                    "historique": un("select count(distinct ref) as musees, min(annee) as debut, max(annee) as fin from historique")}
    R["par_annee"] = lignes("""select annee, count(*) as lignes, count(*) filter (where etat='utilisable') as utilisables, count(*) filter (where etat='sans donnée') as sans_donnee, count(*) filter (where etat='incohérent') as incoherents,
        count(*) filter (where etat='doublon') as doublons, count(*) filter (where total is null) as total_vide, count(*) filter (where ferme='OUI') as marques_fermes, count(*) filter (where ferme='OUI' and total>0) as fermes_avec_entrees,
        sum(total) as entrees_brutes from entrees group by annee order by annee""")
    R["vides_categories"] = un("select count(*) as lignes, " + ", ".join(f'count("{x}") as "{x}"' for x in ("individuel", "scolaires", "groupes_hors_scolaires", "moins_18_ans_hors_scolaires", "_18_25_ans")) +
                               ", count(*) filter (where individuel::bigint+scolaires::bigint+groupes_hors_scolaires::bigint=total::bigint and total::bigint>0) as somme_des_publics_egale_total, count(*) filter (where individuel is not null and scolaires is not null and groupes_hors_scolaires is not null and total::bigint>0) as publics_complets from brut")
    R["doublons"] = lignes("select ref, any_value(nom) as nom, annee, list(total order by total) as totaux from entrees group by ref, annee having count(*)>1 order by all")
    R["coherence"] = un("""select count(*) filter (where total>0) as totaux_positifs, count(*) filter (where total>0 and payant+gratuit=total) as somme_exacte, count(*) filter (where total>0 and payant+gratuit<>total) as somme_fausse,
        count(*) filter (where total>0 and 2*(payant+gratuit)=total) as total_double, count(*) filter (where total=0 and coalesce(payant,0)+coalesce(gratuit,0)>0) as zero_avec_detail, count(*) filter (where total is null) as total_vide, count(*) filter (where least(payant,gratuit,total)<0) as negatifs from entrees""")
    R["sommes_fausses"] = lignes("select annee, ref, nom, payant, gratuit, total from entrees where total>0 and payant+gratuit<>total order by annee, ref")
    R["jointure_museofile"] = lignes(JOINTURE)
    R["identifiants_non_retrouves"] = lignes("select museofile, max(nom) as nom, max(ville) as ville, max(ferme) as ferme, count(*) as lignes, max(annee) as derniere_annee from entrees e where not exists (from museofile m where m.Identifiant=e.museofile) group by museofile order by museofile")
    R["identifiant_partage"] = lignes("select museofile, count(distinct ref) as refs, string_agg(distinct ref, ',' order by ref) as liste, count(distinct annee) as annees from entrees where museofile is not null group by museofile having count(distinct ref)>1 order by refs desc, museofile")
    R["references_mal_formees"] = lignes("select IDPatrimostat as ref, nom_du_musee as nom, annee from brut where length(IDPatrimostat)<>7 or length(coalesce(nullif(lien_avec,''),'0000000'))<>7 order by all")
    R["ferme_constant_par_musee"] = un("select count(*) as musees, count(*) filter (where n>1) as valeur_variable from (select ref, count(distinct coalesce(ferme,'?')) as n from entrees group by ref)")
    R["annee_de_fermeture_2017_2024"] = un("""with x as (select total::bigint as total, annee::int as annee, try_cast(right(anneefermeture, 4) as int) as fermeture from brut where annee::int >= 2017)
        select count(*) filter (where total=0) as zeros, count(*) filter (where total=0 and fermeture is not null) as zeros_avec_annee, count(*) filter (where total=0 and fermeture<annee) as zeros_annee_passee,
        count(*) filter (where total=0 and fermeture=annee) as zeros_meme_annee, count(*) filter (where total=0 and fermeture>annee) as zeros_annee_a_venir, count(*) filter (where total>0 and fermeture<=annee) as avec_entrees_meme_annee_ou_apres from x""")
    R["museofile_sans_frequentation"] = un("select count(*) as n from museofile m where not exists (from entrees e where e.museofile=m.Identifiant)")["n"]
    R["sites_lies"] = lignes("""select e.annee, count(*) as lignes_liees, count(*) filter (where e.total>0) as avec_entrees, count(*) filter (where coalesce(e.total,0)=0) as sans_donnee, count(*) filter (where e.total>0 and t.total=e.total) as meme_total_que_la_tete,
        count(*) filter (where e.total>0 and e.total>t.total) as superieures_a_la_tete from entrees e left join (select ref, annee, max(total) as total from entrees group by all) t on t.ref=e.lien_avec and t.annee=e.annee where e.lien_avec is not null group by e.annee order by e.annee""")
    R["codes_historique"] = lignes("select annee, count(*) as musees, count(nombre) as nombres, count(*) filter (where valeur='NC') as nc, count(*) filter (where valeur='F') as f, count(*) filter (where valeur='SO') as so, count(*) filter (where valeur ilike 'retrait%') as retrait, "
                                   "count(*) filter (where valeur is null) as vides, count(*) filter (where nombre=0) as zeros from historique where mesure='totale' group by annee order by annee")
    R["codes_historique_libelles"] = lignes("select valeur, count(*) as n from historique where mesure='totale' and valeur is not null and nombre is null group by valeur order by n desc, valeur")
    R["recouvrement_2014_2016"] = lignes("""select case when h.nombre>0 then 'nombre' when h.nombre=0 then '0' when h.valeur is null then 'vide' when h.valeur in ('F','NC','SO') then h.valeur else 'autre' end as valeur_historique, count(*) as musees_annees,
        count(*) filter (where e.ref is null) as absents_du_csv, count(*) filter (where e.total=0) as zero_dans_csv, count(*) filter (where e.total>0) as positifs_dans_csv, count(*) filter (where e.total>0 and e.total=h.nombre) as identiques
        from historique h left join (select ref, annee, max(total) as total from entrees group by all) e on e.ref=h.ref and e.annee=h.annee where h.mesure='totale' and h.annee>=2014 group by 1 order by musees_annees desc""")
    R["coherence_historique"] = un("""with h as (select ref, annee, max(nombre) filter (where mesure='totale') as t, max(nombre) filter (where mesure='gratuite') as g, max(nombre) filter (where mesure='payante') as p from historique group by all)
        select count(*) filter (where t>0) as totaux_positifs, count(*) filter (where t>0 and p+g=t) as somme_exacte, count(*) filter (where t>0 and p=0 and g=0) as total_sans_detail from h""")
    R["gratuite_nulle"] = un("select count(*) filter (where gratuit=0) as sans_gratuite_declaree, count(*) filter (where payant=0) as tout_gratuit, count(*) as utilisables from entrees where etat='utilisable'")
    R["annees_utilisables_par_musee"] = lignes("select n as annees_utilisables, count(*) as musees from (select count(*) filter (where etat='utilisable') as n from entrees group by ref) group by n order by n desc")
    R["distribution_2024"] = un("select count(*) as musees, min(total) as min, quantile_cont(total,0.25) as q1, median(total) as mediane, quantile_cont(total,0.75) as q3, max(total) as max from entrees where annee=2024 and etat='utilisable'")
    R["totaux_identiques"] = lignes("""select a.ville, a.ref as ref_1, max(a.nom) as nom_1, b.ref as ref_2, max(b.nom) as nom_2, a.annee, max(a.total) as total, bool_and(a.payant=b.payant and a.gratuit=b.gratuit) as meme_detail
        from entrees a join entrees b on a.annee=b.annee and a.ville=b.ville and a.ref<b.ref and a.total=b.total where a.total>0 group by all order by a.ref, b.ref, a.annee""")
    R["sauts_part_gratuite"] = un("""with p as (select *, abs(gratuit/total - lag(gratuit/total) over (partition by ref order by annee)) as saut from entrees where etat='utilisable')
        select count(saut) as passages, count(*) filter (where saut>0.5) as plus_de_50_points, count(*) filter (where saut>0.5 and annee=2024) as dont_arrivee_en_2024 from p""")
    R["noms_partages_2024"] = un("select count(*) as noms, sum(n)::int as lignes, count(*) filter (where villes<n) as dont_deux_fois_dans_la_meme_ville from (select nom, count(*) as n, count(distinct ville) as villes from entrees where annee=2024 and nom is not null group by nom having count(*)>1)")
    R["constats"] = [
        {"titre": "Le musée médian est proche de 2019, et près d'un musée sur deux est en dessous", "denominateur": "musées utilisables en 2019 et en 2024", "requete": CONSTAT_1.strip(), "resultat": lignes(CONSTAT_1)},
        {"titre": "La part gratuite nationale décrit surtout les grands musées", "denominateur": "musées utilisables chaque année", "requete": CONSTAT_2.strip(), "resultat": lignes(CONSTAT_2)},
        {"titre": "Dix musées concentrent une grande part des entrées", "denominateur": "musées utilisables en 2024", "requete": CONSTAT_3.strip(), "resultat": lignes(CONSTAT_3)},
    ]
    return R


# ---------------------------------------------------------------- regroupements : une ligne qui en absorbe d'autres
def regroupements(c):
    """Preuve : total du CSV = total du classeur pour le musée + totaux du classeur pour les lignes disparues, à l'unité près.
    Indice : lignes apparentées (lien_avec, même identifiant Muséofile, même nom, ou nom du musée cité entre parenthèses) qui passent à 0 ou
    disparaissent l'année où le musée se rapproche de la somme, corrigée de l'évolution médiane des musées cette année-là."""
    T, W = {}, {}
    for ref, an, *x in c.execute("select ref, annee, max(total), max(nom), max(lien_avec), max(museofile) from entrees group by all order by all").fetchall():
        T.setdefault(ref, {})[an] = x
    for ref, an, n in c.execute("select lpad(ref,7,'0'), annee, max(nombre) from historique where mesure='totale' and nombre>0 and annee>=2014 group by all").fetchall():
        W.setdefault(ref, {})[an] = n
    epoque = {x["ref"]: x["nom"].strip() for x in csv.DictReader(open(BRUT / NOMS, encoding="utf-8")) if x["nom"]}
    v = lambda r, a: (T.get(r, {}).get(a) or [0])[0] or 0
    dernier = lambda r, i: next((T[r][a][i] for a in sorted(T[r], reverse=True) if T[r][a][i]), None) if r in T else None
    nom = lambda r: epoque.get(r) or dernier(r, 1) or r
    L = []

    def ajouter(niveau, sens, a, h, S, avant, apres, membres, preuve):
        L.append({"niveau": niveau, "sens": sens, "annee": a, "ref": h, "nom": dernier(h, 1), "nom_dans_le_classeur": epoque.get(h, ""), "lignes_liees": "+".join(S), "noms_lignes_liees": " + ".join(nom(m) for m in S),
                  "total_avant": avant, "total_apres": apres, "total_lignes_liees": membres, "preuve": preuve})

    # 1. sommes exactes entre les deux fichiers, même département, une à trois lignes
    essais, prouves = 0, set()
    for a in (2014, 2015, 2016):
        M = {}
        for m in sorted(W):
            if a in W[m] and v(m, a) == 0:
                M.setdefault(m[:2], []).append(m)
        for h in sorted(T):
            x = W.get(h, {}).get(a, 0)
            if v(h, a) and v(h, a) != x:
                for n in (1, 2, 3):
                    for S in itertools.combinations([m for m in M.get(h[:2], []) if m != h], n):
                        essais += 1
                        if x + sum(W[m][a] for m in S) == v(h, a):
                            prouves |= {(h, a)}
                            ajouter("prouvé", "regroupement" if x else "report", a, h, S, x or None, v(h, a), sum(W[m][a] for m in S), "somme exacte entre le classeur et le CSV")
    # 2. indices dans le CSV
    absorbes = {m for x in L for m in x["lignes_liees"].split("+")}
    G = {a: statistics.median(v(r, a) / v(r, a - 1) for r in T if v(r, a) and v(r, a - 1)) for a in range(2015, 2025)}
    parents = {}
    for h in T:
        court = (dernier(h, 1) or "").strip().lower()
        for m in T:
            if m != h and m[:2] == h[:2] or any(x[2] == h for x in T[m].values()):
                s = [k for k, ok in (("lien_avec", any(x[2] == h for x in T[m].values())), ("identifiant Muséofile", dernier(h, 3) and dernier(h, 3) == dernier(m, 3)),
                                    ("même nom", m[:5] == h[:5] and court and court == (dernier(m, 1) or "").strip().lower()), ("nom cité", len(court) > 12 and f"({court})" in (dernier(m, 1) or "").lower())) if ok]
                if s and m != h:
                    parents.setdefault(h, {})[m] = s

    def ecarts(h0, h1, somme, g):
        """Écart logarithmique à « musée seul » puis à « musée + lignes liées »."""
        return abs(math.log(h1 / (g * h0))), abs(math.log(h1 / (g * (h0 + somme))))
    evenements = []
    for h in sorted(parents):
        for a in range(2015, 2025):
            for sens, x, y in (("regroupement", a - 1, a), ("séparation", a, a - 1)):  # une séparation est un regroupement lu à l'envers
                S = [m for m in sorted(parents[h]) if v(m, x) and not v(m, y)]
                if S and v(h, x) and v(h, y) and (h, a) not in prouves:
                    somme, g = sum(v(m, x) for m in S), G[a] if sens == "regroupement" else 1 / G[a]
                    seul, joint = ecarts(v(h, x), v(h, y), somme, g)
                    if somme >= 0.1 * v(h, x):
                        evenements.append((h, a, sens, x, y, somme, g))
                        if joint < seul:
                            ajouter("probable" if joint < 0.25 else "possible", sens, a, h, S, v(h, a - 1), v(h, a), somme,
                                    f"{' ; '.join(sorted({k for m in S for k in parents[h][m]}))} ; écart à la somme {100 * (math.exp(joint) - 1):.0f} %, au musée seul {100 * (math.exp(seul) - 1):.0f} %")
    # une ligne revendiquée la même année par deux musées ne prouve rien pour l'un ni pour l'autre
    for x in L:
        if x["niveau"] == "probable" and any(y is not x and y["niveau"] != "prouvé" and (y["annee"], y["sens"]) == (x["annee"], x["sens"]) and set(y["lignes_liees"].split("+")) & set(x["lignes_liees"].split("+")) for y in L):
            x["preuve"] += " ; ligne revendiquée par deux musées"
    for x in L:
        if x["niveau"] == "probable" and (x["ref"], x["annee"]) in RETROGRADES:
            x["preuve"] += " ; rétrogradé : " + RETROGRADES[x["ref"], x["annee"]]
        x["niveau"] = "possible" if "deux musées" in x["preuve"] or "rétrogradé" in x["preuve"] else x["niveau"]
    # témoin : mêmes événements, mais avec un musée de taille voisine pris ailleurs
    alea, faux = random.Random(1), 0
    for h, a, sens, x, y, somme, g in evenements:
        autres = [r for r in sorted(T) if r[:2] != h[:2] and v(r, x) and v(r, y) and 0.5 < v(r, x) / v(h, x) < 2]
        faux += sum(j < s and j < 0.25 for s, j in (ecarts(v(r, x), v(r, y), somme, g) for r in alea.choices(autres, k=200))) / 200
    L.sort(key=lambda x: (("prouvé", "probable", "possible").index(x["niveau"]), x["ref"], x["annee"]))
    with open(RACINE / "analyse/regroupements.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, list(L[0]), lineterminator="\n"); w.writeheader(); w.writerows(L)
    with open(RACINE / "analyse/noms.csv", "w", newline="", encoding="utf-8") as f:
        csv.writer(f, lineterminator="\n").writerows([("ref", "annee_debut", "annee_fin", "nom", "decision", "source")] + NOMS_A_AFFICHER)
    muets = [{"ref": m, "nom": nom(m), "rattache_a": h, "nom_rattachement": dernier(h, 1)} for h in sorted(parents) for m in sorted(parents[h]) if "lien_avec" in parents[h][m] and m not in absorbes and not any(v(m, a) for a in range(2014, 2025))]

    # 3. effet sur la comparaison 2019-2024 : on ajoute en 2019 les lignes absorbées depuis
    U = {(r, a): n for r, a, n in c.execute("select ref, annee, total from entrees where etat='utilisable' and annee in (2019, 2024)").fetchall()}
    P = {r: [n, U[r, 2024]] for (r, a), n in U.items() if a == 2019 and (r, 2024) in U}
    evol = lambda D: round(100 * (sum(x[1] for x in D.values()) / sum(x[0] for x in D.values()) - 1), 1)
    etapes, brut = [], evol(P)
    for x in L:
        if x["sens"] == "regroupement" and x["niveau"] == "probable" and x["annee"] > 2019 and x["ref"] in P:
            S = [m for m in x["lignes_liees"].split("+") + [g for h, g in [GALERIE_SANS_NOM] if h == x["ref"]] if (m, 2019) in U and (m, 2024) not in U]
            if S:
                P[x["ref"]][0] += sum(U[m, 2019] for m in S)
                etapes.append({"ref": x["ref"], "nom": x["nom"], "annee": x["annee"], "total_2019": U[x["ref"], 2019], "total_2019_avec_lignes_absorbees": P[x["ref"]][0], "total_2024": U[x["ref"], 2024], "evolution_cumulee_pct": evol(P)})
    sans = {r: x for r, x in P.items() if r != "7510307"}
    return {"essais_sommes_exactes": essais, "par_niveau": {n: sum(x["niveau"] == n for x in L) for n in ("prouvé", "probable", "possible")}, "indices_examines": len(evenements), "probables_attendus_par_hasard": round(faux, 1),
            "liste": L, "lies_toujours_sans_donnee": muets,
            "comparaison_2019_2024": {"telle_quelle_pct": brut, "corrections": etapes, "sans_carnavalet_en_plus_pct": evol(sans), "musee_median_pct": round(100 * (statistics.median(x[1] / x[0] for x in P.values()) - 1), 1),
                                      "part_en_baisse_pct": round(100 * sum(x[1] < x[0] for x in P.values()) / len(P), 1)}}


def deriver(c):
    DERIVE.mkdir(parents=True, exist_ok=True)
    f = DERIVE / "entrees.parquet"
    c.execute(f"copy (select * from entrees order by ref, annee, total) to '{f}' (format parquet, compression zstd)")
    return {"fichier": str(f.relative_to(RACINE)), "octets": f.stat().st_size, "lignes": c.execute("select count(*) from entrees").fetchone()[0]}


def ecrire_reference():
    REF.mkdir(parents=True, exist_ok=True)
    def filtrer(nom, sep, garder):
        with open(BRUT / FICHIERS[nom], encoding="utf-8-sig", newline="") as f:
            r = csv.DictReader(f, delimiter=sep)
            L = [x for x in r if garder(x)]
        with open(REF / FICHIERS[nom], "w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, r.fieldnames, delimiter=sep, lineterminator="\n"); w.writeheader(); w.writerows(L)
        return L
    F = filtrer("frequentation", ";", lambda x: x["region"] == "Bretagne" or x["IDPatrimostat"] in CAS_REFERENCE)
    refs, ids = {x["IDPatrimostat"] for x in F}, {x["IDMuseofile"] for x in F}
    filtrer("historique", ",", lambda x: x["ref"] in refs and int(x["annee"]) >= 2014)
    filtrer("museofile", ",", lambda x: x["Identifiant"] in ids)
    c = duckdb.connect()
    charger(c, REF)
    lignes, un = requetes(c)
    A = {"regles": {"perimetre": "musées de Bretagne, plus quelques cas particuliers ; historique limité à 2014-2016",
                    "reference": "IDPatrimostat complété à gauche par des zéros jusqu'à 7 caractères",
                    "etat": "dans cet ordre : « sans donnée » si total vide ou 0 ; « incohérent » si payant ou gratuit manque ou si payant + gratuit diffère du total ; « doublon » si le musée a plusieurs lignes la même année ; sinon « utilisable »",
                    "jointure": "musées distincts (référence) dont IDMuseofile existe dans museofile_reduit.csv ; comparaison stricte du texte",
                    "part_gratuite": "100 x somme des gratuits / somme des totaux, lignes utilisables", "mediane": "interpolation linéaire"},
         "etats_par_annee": lignes("select annee, etat, count(*) as lignes from entrees group by all order by all"), "jointure": lignes(JOINTURE),
         "constat_1": lignes(CONSTAT_1)[0], "constat_2": lignes(CONSTAT_2), "constat_3": lignes(CONSTAT_3)[0],
         "recouvrement_historique": un("select count(*) as nombres_positifs, count(*) filter (where e.total=h.nombre) as identiques from historique h join (select ref, annee, max(total) as total from entrees group by all) e using (ref, annee) where h.mesure='totale' and h.nombre>0")}
    (REF / "attendus.json").write_text(json.dumps(A, ensure_ascii=False, indent=1, default=float) + "\n", encoding="utf-8")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--hors-ligne", action="store_true")
    a.add_argument("--reference", action="store_true")
    o = a.parse_args()
    for d in (BRUT, TMP):
        d.mkdir(parents=True, exist_ok=True)
    manifeste = json.loads(MANIFESTE.read_text()) if MANIFESTE.exists() else {}
    for nom in SOURCES:
        if not o.hors_ligne:
            acquerir(nom, manifeste)
        if hashlib.sha256((BRUT / manifeste[nom]["fichier"]).read_bytes()).hexdigest() != manifeste[nom]["sha256_fichier"]:
            raise SystemExit(f"{nom} : empreinte différente du manifeste")
    c = duckdb.connect()
    c.execute(f"set threads=4; set memory_limit='1GB'; set temp_directory='{TMP}'")
    charger(c, BRUT)
    R = {"sources": manifeste, "colonnes_museofile_gardees": GARDEES, **analyser(c), "regroupements": regroupements(c), "derive": deriver(c)}
    if o.reference:
        ecrire_reference()
    (RACINE / "analyse/resultats.json").write_text(json.dumps(R, ensure_ascii=False, indent=1, default=float) + "\n", encoding="utf-8")
    print("analyse/resultats.json écrit")


if __name__ == "__main__":
    main()
