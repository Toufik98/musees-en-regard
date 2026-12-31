"""Règles : l'échantillon de Bretagne contre les attendus de l'analyse, puis l'extrait complet contre docs/donnees.md."""
import csv
import hashlib
import io
from collections import Counter

import pytest
from conftest import ORIGINALS, REFERENCE, sample

from app import importer, museums

HEADER = ORIGINALS["attendance"].decode().split("\n")[0]
PARTS = "attendance", "catalogue", "workbook"


@pytest.fixture(scope="module")
def brittany():
    return museums.build(ORIGINALS["attendance"], importer.reduce_catalogue(ORIGINALS["catalogue"]),
                         importer.reduce_workbook(ORIGINALS["workbook"]), 2026)


@pytest.fixture(scope="module")
def full():
    return museums.build(*map(sample, PARTS), 2026)


def make(*rows: str, catalogue: str = "", workbook: str = ""):
    """Petit fichier : ref, fiche, nom, lien, ville, année, payant, gratuit, total."""
    lines = [HEADER]
    for row in rows:
        ref, sheet, name, link, city, year, paid, free, total = row.split(",")
        lines.append(f"{ref};{sheet};Grand-Est;Aube;;NON;;{name};{link};{city};10387;{year};{paid};{free};{total};;;;;")
    found, _ = museums.build("\n".join(lines).encode(), f"Identifiant,Ville,Domaine_thematique\n{catalogue}".encode(),
                             f"ref,name,2014,2015,2016\n{workbook}".encode(), 2026)
    return {museum["ref"]: museum for museum in found}


def at(museum: dict, year: int) -> dict:
    return next(found for found in museum["years"] if found["year"] == year)


# ------------------------------------------------------------------ attendus de l'analyse
def test_reference_states(brittany):
    names = {"sans donnée": "no_data", "incohérent": "inconsistent", "doublon": "duplicate", "utilisable": "usable"}
    expected = Counter({(row["annee"], names[row["etat"]]): row["lignes"] for row in REFERENCE["etats_par_annee"]})
    found = Counter({(row["year"], state): row[state] for row in brittany[1]["coverage"] for state in names.values()})
    assert +found == expected


def test_reference_findings(brittany):
    findings, one, three = brittany[1]["findings"], REFERENCE["constat_1"], REFERENCE["constat_3"]
    assert findings["since_2019"] == {
        "from": 2019, "to": 2024, "museums": one["musees"], "lower": one["musees"] - one["au_moins_autant_qu_en_2019"],
        "lower_pct": round(100 - one["pct"], 1), "median_change_pct": one["evolution_du_musee_median_pct"]}
    assert findings["free_share"] == [
        {"year": row["annee"], "museums": row["musees"], "entries_pct": row["part_gratuite_des_entrees_pct"],
         "median_museum_pct": row["part_gratuite_du_musee_median_pct"], "all_free": row["musees_100_pct_gratuits"],
         "none_free": row["musees_sans_entree_gratuite_declaree"]} for row in REFERENCE["constat_2"]]
    assert findings["size"] == {
        "year": 2024, "museums": three["musees"], "entries": three["entrees"], "median_entries": three["entrees_du_musee_median"],
        "under_10000": three["moins_de_10000"], "top_10_pct": three["part_des_10_premiers_pct"],
        "under_10000_pct": three["part_des_moins_de_10000_pct"]}


def test_reference_join(brittany):
    assert [(row["year"], row["museums"], row["in_catalogue"]) for row in brittany[1]["coverage"]] == [
        (row["annee"], row["musees"], row["retrouves"]) for row in REFERENCE["jointure"]]


# ------------------------------------------------------------------ fichier complet
def test_the_extract_is_the_published_file():
    """Empreinte notée dans docs/donnees.md."""
    assert hashlib.sha256(sample("attendance")).hexdigest() == "b44aa86207bccf9badd44b22b7b5a508e80bac597ffc23d8ce16e45492f430a6"


def test_full_volumes(full):
    found, summary = full
    assert summary["rows"] == 12292 and len(found) == summary["museums"] == 1246 and summary["years"] == list(range(2014, 2025))
    assert summary["complete_museums"] == 539 and sum(not museum["usable_years"] for museum in found) == 91
    table = """2014 1170 1004 165 1 0 1152
               2015 1133 982 151 0 0 1115
               2016 1118 996 122 0 0 1106
               2017 1107 993 104 10 0 1095
               2018 1152 1026 123 3 0 1139
               2019 1155 1015 139 1 0 1143
               2020 1100 944 152 4 0 1088
               2021 1157 988 165 0 4 1142
               2022 1103 958 145 0 0 1093
               2023 1057 908 149 0 0 1048
               2024 1040 882 156 2 0 1035"""
    keys = "year", "rows", "usable", "no_data", "inconsistent", "duplicate", "in_catalogue"
    assert [[row[key] for key in keys] for row in summary["coverage"]] == [list(map(int, line.split())) for line in table.splitlines()]


def test_full_findings(full):
    findings = full[1]["findings"]
    assert findings["since_2019"] == {"from": 2019, "to": 2024, "museums": 824, "lower": 384, "lower_pct": 46.6, "median_change_pct": 2.3}
    assert findings["free_share"][-1] == {"year": 2024, "museums": 882, "entries_pct": 40.6, "median_museum_pct": 51.0,
                                          "all_free": 147, "none_free": 88}
    size = findings["size"]
    assert (size["median_entries"], size["under_10000"], size["top_10_pct"], size["under_10000_pct"]) == (14886, 351, 44.8, 2.2)


def test_full_notes(full):
    """386 sauts de plus de 50 points, dont 55 à l'arrivée en 2024 ; 544 gratuités à 0 ; cinq totaux identiques."""
    years = [(museum["ref"], year) for museum in full[0] for year in museum["years"]]
    breaks = [year["year"] for _, year in years if "share_break" in year["notes"]]
    assert len(breaks) == 386 and breaks.count(2024) == 55
    assert sum("free_zero" in year["notes"] for _, year in years) == 544
    assert {(ref, year["year"], *year["identical_total_with"]) for ref, year in years if "identical_total" in year["notes"]} == {
        (*pair, ) for a, b, found in (("5618101", "5618102", (2014, 2015, 2022)), ("0615501", "0615502", (2015, 2016)))
        for number in found for pair in ((a, number, b), (b, number, a))}
    with_share = [year for _, year in years if year["share_change_pts"] is not None]
    assert len(with_share) == 9541


def test_full_perimeters(full):
    """16 cas prouvés et 10 probables ; les 9 possibles ne sortent pas."""
    main = Counter(entry["level"] for museum in full[0] for year in museum["years"] for entry in year["perimeter"] if entry["role"] == "main")
    assert main == {"proven": 16, "probable": 10}
    assert all(row["name"] for museum in full[0] for year in museum["years"] for entry in year["perimeter"] for row in entry["with"])
    assert full[1]["groupings"] == {"proven": 16, "probable": 10, "checked_through": 2024, "to_review": 0}


def test_full_missing(full):
    """Les zéros de 2014 à 2016 gardent le code que porte le classeur ; aucun retrait parmi les musées du fichier."""
    missing = Counter((year["missing"]["reason"], year["missing"]["workbook"]) for museum in full[0] for year in museum["years"]
                      if year["missing"] and year["year"] <= 2016)
    assert missing["published_zero", "closed"] == 366 and missing["published_zero", "not_communicated"] == 32
    assert missing["no_row", "closed"] == 38 and missing["no_row", "not_communicated"] == 159 and missing["no_row", "not_applicable"] == 3
    assert missing["published_zero", "number"] == 5 and missing["no_row", "number"] == 33
    assert not any(code == "label_withdrawn" for _, code in missing)
    assert all(year["missing"]["workbook"] is None for museum in full[0] for year in museum["years"] if year["missing"] and year["year"] > 2016)


def test_full_workbook_totals(full):
    """38 nombres dans le classeur : 27 à citer seuls, et 11 déjà comptés, ou probablement, sur une autre ligne."""
    known = {row["ref"]: row for row in museums.read(sample("workbook"), ["ref", *museums.WORKBOOK_YEARS])}
    empty = [(museum["ref"], year, year["missing"]) for museum in full[0] for year in museum["years"] if year["missing"]]
    cited = {(ref, year["year"]): missing["workbook_total"] for ref, year, missing in empty if missing["workbook_total"] is not None}
    linked = [(ref, year) for ref, year, missing in empty if missing["workbook"] == "number" and (ref, year["year"]) not in cited]
    assert len(cited) == 27 and all(total == int(known[ref][str(year)]) for (ref, year), total in cited.items())
    assert all((missing["workbook"], missing["reason"], year["perimeter"]) == ("number", "no_row", [])
               for ref, year, missing in empty if (ref, year["year"]) in cited)
    assert len(linked) == 11 and all(row["role"] == "linked" for _, year in linked for row in year["perimeter"])
    assert [cited["7511402", year] for year in (2014, 2015, 2016)] == [356762, 505085, 512284]
    assert ("6938602", 2015) not in cited and known["6938602"]["2015"] == "880596"  # le total de Confluences


def test_workbook_totals_enter_no_calculation(full):
    """Sans les nombres du classeur, tout le reste est identique : totaux, écarts, notes, constats."""
    text = sample("workbook").decode()
    rows = list(csv.DictReader(io.StringIO(text)))
    out = io.StringIO()
    writer = csv.DictWriter(out, rows[0])
    writer.writeheader()
    writer.writerows(row | {year: "7" if row[year].isdecimal() and row[year] != "0" else row[year] for year in museums.WORKBOOK_YEARS} for row in rows)
    found, summary = museums.build(sample("attendance"), sample("catalogue"), out.getvalue().encode(), 2026)
    changed = 0
    for before, after in zip(full[0], found, strict=True):
        for one, other in zip(before["years"], after["years"], strict=True):
            if one != other:
                changed += 1
                assert other["missing"]["workbook_total"] == 7
                assert one | {"missing": one["missing"] | {"workbook_total": 7}} == other
        assert before | {"years": None} == after | {"years": None}
    assert changed == 27 and summary == full[1]


def test_every_museum_can_be_named(full):
    found = {museum["ref"]: museum for museum in full[0]}
    assert all(museum["name"] and museum["city"] and museum["region"] for museum in full[0])
    # Sans nom dans le fichier : celui du classeur.
    assert (found["5746303"]["name"], found["6249801"]["name"]) == ("Centre Pompidou de Metz", "Louvre-Lens")
    assert found["7510507"]["name"].startswith("Galerie de Botanique")
    # Même nom et même ville : il faut afficher la référence. Seul Rochefort reste ainsi, faute de nom dans le classeur.
    assert {museum["ref"] for museum in full[0] if museum["show_ref"]} == {"1729904", "1729905"}
    assert len({(m["name"], m["city"], m["ref"] if m["show_ref"] else "") for m in full[0]}) == 1246


RENAMED = {"7511201": "Aquarium tropical", "7511203": "Établissement public de la Porte Dorée", "1610202": "Musée des Arts du Cognac",
           "3018907": "Musée des Cultures Taurines", "4900704": "Galerie David d'Angers", "5763101": "Jardin d'Hiver, Musée de la Faïence",
           "1038702": "Musée historique de Troyes", "6938602": "Muséum d'histoire naturelle", "7510403": "Crypte archéologique", "7511402": "Les Catacombes",
           # Autre ville que leur musée de rattachement, qui leur prêtait aussi son nom.
           "1307901": "Musée de l'Uniforme", "2926101": "Écomusée des monts d'Arrée - Maison Cornec", "4417501": "Musée du Chaume",
           "9204802": "Musée-Atelier Rodin"}


def test_no_line_borrows_the_name_of_another(full, monkeypatch):
    """Même nom qu'une ligne de la même ville ou reliée, autre nom dans le classeur : la ligne doit être relue dans noms.csv."""
    assert full[1]["names_to_review"] == []
    found = {museum["ref"]: museum for museum in full[0]}
    for ref, name in RENAMED.items():
        assert found[ref]["name"].startswith(name) and found[ref]["file_name"] and not found[ref]["names"][-1]["in_file"], ref
    # Sans la relecture, la règle retrouve ces lignes et celles dont le nom est gardé exprès.
    kept = museums.reviewed("regroupements")
    monkeypatch.setattr(museums, "reviewed", lambda name: kept if name == "regroupements" else [])
    assert set(museums.build(*map(sample, PARTS), 2026)[1]["names_to_review"]) == {
        *RENAMED, "1038703", "1610201", "4900701", "5763102", "7511202", "2903801", "7510703", "8313704"}


def test_reviewed_names_say_what_they_do(full):
    """« gardé » : exactement le nom du fichier. « remplacé » : un autre. Le nom cité en source est bien celui du classeur."""
    found = {museum["ref"]: museum for museum in full[0]}
    workbook = {row["ref"]: row["name"] for row in museums.read(sample("workbook"), ["ref", "name"])}
    for row in museums.reviewed("noms"):
        segment = next(name for name in found[row["ref"]]["names"] if name["name"] == row["nom"])
        assert segment["in_file"] is {"gardé": True, "remplacé": False}[row["decision"]], row
        assert row["source"].startswith(("CSV : ", f"classeur 2001-2016 : « {workbook[row['ref']]} »")), row


def test_cities_and_regions(full):
    found = {museum["ref"]: museum for museum in full[0]}
    assert found["0105301"]["city"] == "Bourg-en-Bresse" and found["1038703"]["region"] == "Grand Est"
    cities = {museum["city"] for museum in full[0]}
    assert {"Saint-Malo", "Saint-Lô", "Étaples", "Le Kremlin-Bicêtre", "Marly-le-Roi", "L'Isle-Adam", "Paris"} <= cities
    assert not [city for city in cities if city.isupper() or "St " in city or "  " in city or ")" in city.removesuffix("(Ville)")]
    assert "Pays de la Loire" in {museum["region"] for museum in full[0]}


def test_domains(full):
    """Une seule écriture par domaine, et la table de correspondance est publiée."""
    domains = {domain for museum in full[0] for domain in museum["domains"]}
    assert len({domain.casefold() for domain in domains}) == len(domains) and {"Beaux-arts", "Ethnologie", "Océanie"} <= domains
    corrections = {(row["from"], row["to"]) for row in full[1]["domain_corrections"]}
    assert {("Beaux-Arts", "Beaux-arts"), ("Ethnonolgie", "Ethnologie"), ("Amériques", "Amérique"),
            ("Scieinces et techniques", "Sciences et techniques")} <= corrections
    assert all(domain[0].isupper() for domain in domains)
    assert not domains & {before for before, _ in corrections}


# ------------------------------------------------------------------ petits cas
def test_five_kinds_of_absence():
    """Zéro publié, total vide, ligne absente, et ce que le classeur en dit de 2014 à 2016."""
    found = make("0000001,,a,,X,2014,0,0,0", "0000001,,a,,X,2015,0,0,0", "0000001,,a,,X,2017,,,", "0000001,,a,,X,2018,5,5,10",
                 workbook="0000001,A,F,NC,Retrait d'appelaltion\n0000002,B,1,2,3")["0000001"]
    assert [year["missing"] for year in found["years"]] == [
        {"reason": "published_zero", "workbook": "closed", "workbook_total": None},
        {"reason": "published_zero", "workbook": "not_communicated", "workbook_total": None},
        {"reason": "no_row", "workbook": "label_withdrawn", "workbook_total": None},
        {"reason": "empty", "workbook": None, "workbook_total": None}, None]
    assert [year["state"] for year in found["years"]] == ["no_data"] * 4 + ["usable"]
    assert [year["total"] for year in found["years"]] == [None] * 4 + [10]
    assert all(year["free_share_pct"] is None for year in found["years"][:4])


@pytest.mark.parametrize(("code", "expected"), [("SO", "not_applicable"), ("Transfert à Nice", "other"), ("", None), ("0", "zero"), ("12", "number"), ("12²", "other")])
def test_workbook_codes(code, expected):
    found = make("0000001,,a,,X,2014,0,0,0", "0000001,,a,,X,2015,1,1,2", workbook=f"0000001,A,{code},F,")["0000001"]
    assert found["years"][0]["missing"]["workbook"] == expected
    assert found["years"][0]["missing"]["workbook_total"] == (12 if expected == "number" else None)
    assert found["years"][1]["missing"] is None  # le fichier récent prime sur le classeur


def test_share_break_is_strict_and_skips_missing_years():
    found = make("0000001,,a,,X,2018,75,25,100", "0000001,,a,,X,2019,25,75,100", "0000001,,a,,X,2020,0,0,0",
                 "0000001,,a,,X,2021,751,249,1000")["0000001"]
    assert [year["share_change_pts"] for year in found["years"]] == [None, 50.0, None, -50.1]
    assert ["share_break" in year["notes"] for year in found["years"]] == [False, False, False, True]


def test_rounding_is_half_up():
    found = make("0000001,,a,,X,2018,1999,1,2000", "0000001,,a,,X,2019,667,333,1000")["0000001"]
    assert [year["free_share_pct"] for year in found["years"]] == [0.1, 33.3]


def test_identifier_and_links():
    """Zéro initial perdu, musée relié à lui-même, lien présent une seule année."""
    found = make("810501,,a,,X,2018,1,1,2", "0810501,,a,,X,2019,1,1,2", "0000002,,b,810501,X,2018,1,2,3", "0000002,,b,,X,2019,1,2,3",
                 "0000003,,c,0000003,X,2019,2,2,4")
    assert set(found) == {"0810501", "0000002", "0000003"} and found["0810501"]["usable_years"] == 2
    assert found["0000002"]["linked_to"] == {"ref": "0810501", "name": "a", "city": "X"} and found["0810501"]["attached"] == ["0000002"]
    assert found["0000003"]["linked_to"] is None


def test_latest_known_sheet_gives_the_domains():
    found = make("0000001,M1,a,,X,2018,1,1,2", "0000001,M9999,,,X,2019,1,1,2", catalogue="M1,Troyes,Histoire")["0000001"]
    assert found["domains"] == ["Histoire"] and found["name"] == "a"


@pytest.mark.parametrize("row", [
    "0000001,,a,,X,2018,-1,1,0", "0000001,,a,,X,2018,1.5,1,2", "0000001,,a,,X,1018,1,1,2", "0000001,,a,,X,2027,1,1,2",
    "00000012,,a,,X,2018,1,1,2", ",,a,,X,2018,1,1,2", "0000001,,a,,X,2018,1 000,1,2"])
def test_unexpected_value_stops_the_import(row):
    with pytest.raises(ValueError, match="ligne 2"):
        make(row)


def test_missing_column_stops_the_import():
    with pytest.raises(ValueError, match="gratuit"):
        museums.build(HEADER.replace("gratuit", "gratuits").encode(), b"", b"", 2026)
