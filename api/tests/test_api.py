"""Contrat de l'API et tests d'acceptation du brief, sur l'extrait complet."""
import csv
import io
import json
import re

import pytest
from conftest import API, BREST, CARNAC, CONCARNEAU, DINAN, MONTFORT
from fastapi.testclient import TestClient

from app import features
from app.main import app

CATACOMBES, CRYPTE = "7511402", "7510403"
PAIR = {"a": CONCARNEAU, "b": CARNAC}


# ------------------------------------------------------------------ tests d'acceptation
def test_c1_initial_state(get):
    answer = get("/compare", **PAIR)
    assert answer["shared_years"] == list(range(2014, 2025)) and answer["coverage"] == {"shared": 11, "total": 11}
    last = [answer[side]["years"][-1] for side in "ab"]
    assert [(y["year"], y["total"], y["free_share_pct"], y["state"]) for y in last] == [
        (2024, 42814, 43.2, "usable"), (2024, 34933, 14.8, "usable")]
    assert last[0] == {"year": 2024, "state": "usable", "total": 42814, "free": 18487, "paid": 24327, "free_share_pct": 43.2,
                       "share_change_pts": last[0]["share_change_pts"], "missing": None, "notes": [], "perimeter": [], "identical_total_with": []}
    assert [(answer[s]["name"], answer[s]["city"]) for s in "ab"] == [
        ("musée de la pêche", "Concarneau"), ("musée de préhistoire Miln-le-Rouzic", "Carnac")]
    assert answer["comparability"] == {"year": 2024, "size_ratio": 1.23, "similar_size": True, "shared_domains": ["Ethnologie"]}
    assert answer["warnings"] == []


def test_c2_evolution(get):
    evolution = get("/compare", **PAIR)["evolution"]
    assert (evolution["from"], evolution["to"]) == (2019, 2024)
    a, b = evolution["a"], evolution["b"]
    assert (a["total_from"], a["total_to"], a["total_change_pct"]) == (42480, 42814, 0.8)
    assert (b["total_from"], b["total_to"], b["total_change_pct"]) == (36688, 34933, -4.8)
    assert not a["perimeter_changed"] and not b["perimeter_changed"]
    chosen = get("/compare", **PAIR, from_=2014, to=2020)["evolution"]
    assert (chosen["from"], chosen["to"]) == (2014, 2020)


def test_c3_zero(year):
    """Dinan : 2015 publié à 0, 2016 sans ligne ; le classeur porte « F » en 2015."""
    assert year(DINAN, 2015)["missing"] == {"reason": "published_zero", "workbook": "closed", "workbook_total": None}
    assert year(DINAN, 2016)["missing"]["reason"] == "no_row" and year(DINAN, 2023)["missing"] == {"reason": "published_zero", "workbook": None, "workbook_total": None}
    for number in (2015, 2016, 2023):
        found = year(DINAN, number)
        assert found["state"] == "no_data"
        assert [found[key] for key in ("total", "free", "paid", "free_share_pct")] == [None] * 4
    assert year(DINAN, 2019)["total"] == 19080


def test_c4_no_data(get):
    museum = get(f"/museums/{MONTFORT}")
    assert museum["usable_years"] == 0 and [y["state"] for y in museum["years"]] == ["no_data"] * 11
    answer = get("/compare", a=MONTFORT, b=CONCARNEAU)
    assert answer["shared_years"] == [] and answer["evolution"] is None and answer["comparability"] is None
    assert answer["coverage"] == {"shared": 0, "total": 11} and answer["warnings"] == ["no_shared_year"]
    assert answer["poster"]["period"] is None and answer["poster"]["link"].startswith(f"?a={MONTFORT}&b={CONCARNEAU}&snap=")
    similar = get(f"/museums/{MONTFORT}/similar")
    assert similar["museums"] == [] and similar["empty_because"] == "no_usable_year"


def test_c5_shared_years(get):
    answer = get("/compare", a=CONCARNEAU, b=BREST)
    assert answer["coverage"]["shared"] == 10 and 2022 not in answer["shared_years"]
    assert answer["b"]["years"][8]["missing"]["reason"] == "no_row"
    refused = get("/compare", 422, a=CONCARNEAU, b=BREST, from_=2022)["detail"]
    assert refused["code"] == "year_not_shared" and refused["shared_years"] == answer["shared_years"]


def test_c6_inconsistent(year):
    found = year("2614601", 2017)
    assert found["state"] == "inconsistent" and found["missing"] is None
    assert [found[key] for key in ("total", "free", "paid", "free_share_pct")] == [None] * 4


def test_c7_duplicate(year):
    for ref in ("7218102", "1305201"):
        found = year(ref, 2021)
        assert found["state"] == "duplicate" and found["total"] is None


def test_c8_free_zero(year):
    found = year("3536002", 2024)
    assert (found["total"], found["free"], found["free_share_pct"]) == (78000, 0, 0.0) and "free_zero" in found["notes"]


def test_c9_share_break(year):
    before, after = year("3523803", 2023), year("3523803", 2024)
    assert (before["free_share_pct"], after["free_share_pct"], after["share_change_pts"]) == (96.3, 3.6, -92.7)
    assert after["notes"] == ["share_break"] and "share_break" not in before["notes"]


def test_c10_identifiers(get, year):
    troyes = get("/museums/1038703")
    assert troyes["name"] == "musée de la Renaissance en Champagne" and troyes["city"] == "Troyes" and troyes["domains"]
    assert year("1038703", 2024)["total"] == 9204
    marine = {museum["ref"] for museum in get("/museums", q="musée national de la marine", limit=200)["museums"]}
    assert {"1729904", "1729905", "2901902", "5618101", "7511618", "8313704"} <= marine
    assert get("/museums/810501")["ref"] == "0810501" and year("0810501", 2022)["state"] == "usable"


def test_c11_linked(get):
    museum = get("/museums/5618101")
    assert museum["linked_to"]["ref"] == "7511618" and museum["linked_to"]["city"] == "Paris"
    assert "linked" in get("/compare", a="5618101", b=CONCARNEAU)["warnings"]
    for ref in (CONCARNEAU, "5618102", "7511618"):
        assert all(get(f"/museums/{found['ref']}")["linked_to"] is None for found in get(f"/museums/{ref}/similar", limit=50)["museums"])


def test_c12_poster(get):
    answer = get("/compare", **PAIR)
    poster = answer["poster"]
    assert poster == {
        "period": {"from": 2014, "to": 2024}, "coverage": {"shared": 11, "total": 11}, "file_date": "2026-12-28",
        "checked_at": "2026-12-31T11:00:00Z", "attribution": "Ministère de la Culture, Licence Ouverte",
        "link": f"?a={CONCARNEAU}&b={CARNAC}&y=2024&snap={answer['revision']}"}
    assert re.fullmatch("[0-9a-f]{12}", answer["revision"])


def test_c14_no_cause(client):
    """Ni cause, ni « visiteurs », ni « fermé » dans les textes que l'API publie."""
    texts = json.dumps(client.get("/api/openapi.json").json(), ensure_ascii=False) + client.get(f"{API}/meta").text
    for word in ("grâce à", "à cause de", "attire", "visiteurs", "inversion"):
        assert word not in texts


# ------------------------------------------------------------------ périmètre, noms, totaux identiques
def test_perimeter_probable(get, year):
    """Muséum 2022 : hausse de 232 046 à 1 769 189, galeries comptées avec lui."""
    entry = year("7510508", 2022)["perimeter"][0]
    assert (entry["level"], entry["change"], entry["role"]) == ("probable", "grouping", "main")
    assert [row["ref"] for row in entry["with"]] == ["7510502", "7510503", "7511609"] and all(row["name"] for row in entry["with"])
    assert "perimeter" in year("7510508", 2022)["notes"] and not year("7510508", 2023)["perimeter"]
    linked = year("7510503", 2022)
    assert linked["missing"]["reason"] == "no_row" and linked["perimeter"][0]["role"] == "linked"
    assert linked["perimeter"][0]["with"][0]["ref"] == "7510508"
    answer = get("/compare", a="7510508", b=CONCARNEAU)
    assert answer["evolution"]["a"]["perimeter_changed"] and not answer["evolution"]["b"]["perimeter_changed"]
    assert "perimeter" in answer["warnings"]
    after = get("/compare", a="7510508", b=CONCARNEAU, from_=2022, to=2024)
    assert not after["evolution"]["a"]["perimeter_changed"]


def test_perimeter_proven_counts_from_its_own_year(get, year):
    """Angers 2016 compte la galerie David d'Angers : partir de 2016 compare déjà deux périmètres."""
    assert year("4900701", 2016)["perimeter"][0]["level"] == "proven"
    assert get("/compare", a="4900701", b=CONCARNEAU, from_=2016, to=2024)["evolution"]["a"]["perimeter_changed"]
    assert not get("/compare", a="4900701", b=CONCARNEAU, from_=2017, to=2024)["evolution"]["a"]["perimeter_changed"]


@pytest.mark.parametrize(("ref", "number"), [("1610202", 2023), ("2505607", 2015), ("4205202", 2020), ("7012201", 2024), ("7511201", 2015)])
def test_possible_grouping_is_not_shown(year, ref, number):
    assert year(ref, number)["perimeter"] == []


def test_names_by_year(get):
    museum = get("/museums/7510508")
    assert museum["name"] == "muséum national d'histoire naturelle" and museum["file_name"] is None
    assert [(row["from"], row["to"], row["in_file"]) for row in museum["names"]] == [(2014, 2021, False), (2022, 2024, True)]
    assert museum["names"][0]["name"].startswith("Galerie d'Anatomie comparée")
    crypt = get("/museums/7510403")
    assert crypt["name"] == "Crypte archéologique du parvis Notre-Dame" and "Carnavalet" in crypt["file_name"]
    assert {m["ref"] for m in get("/museums", q="carnavalet")["museums"]} == {"7510307", "7510403", "7511402"}


def test_identical_totals(get):
    answer = get("/compare", a="5618101", b="5618102")
    assert answer["identical_total_years"] == [2014, 2015, 2022]
    assert {"identical_totals", "linked"} <= set(answer["warnings"])
    assert "5618101" not in {m["ref"] for m in get("/museums/5618102/similar", limit=50)["museums"]}
    for a, b in (("0615501", "0615502"), ("0615502", "0615501")):
        assert b not in {m["ref"] for m in get(f"/museums/{a}/similar", limit=50)["museums"]}


# ------------------------------------------------------------------ mur et recherche
@pytest.mark.parametrize("query", ["peche concarneau", "PÊCHE", "Pêche, Concarneau", "2903901", "concarn"])
def test_search_ignores_accents(get, query):
    assert CONCARNEAU in {museum["ref"] for museum in get("/museums", q=query)["museums"]}


def test_search_details(get):
    assert {"Louvre-Lens", "musée du Louvre"} <= {museum["name"] for museum in get("/museums", q="louvre")["museums"]}
    # Le mot entier passe devant le début de mot : Brest avant « Bresse ».
    assert get("/museums", q="bres")["total"] > get("/museums", q="brest")["total"] and get("/museums", q="brest")["museums"][0]["city"] == "Brest"
    assert get("/museums", q="st malo")["total"] == get("/museums", q="saint-malo")["total"] > 0
    assert get("/museums", q="oeuvre notre dame strasbourg")["total"] == get("/museums", q="œuvre Notre-Dame Strasbourg")["total"] == 1
    assert get("/museums", q="zzzz") == {"total": 0, "offset": 0, "limit": 60, "years": list(range(2014, 2025)), "museums": []}
    assert get("/museums", q="!!")["total"] == 0 and get("/museums", q="  ")["total"] == 1246


def test_wall(get):
    """Les 539 musées complets d'abord, puis les autres ; aucune perte ni répétition entre les pages."""
    refs, usable = [], []
    for offset in range(0, 1246, 200):
        page = get("/museums", offset=offset, limit=200)
        assert page["total"] == 1246
        refs += [museum["ref"] for museum in page["museums"]]
        usable += [museum["usable_years"] for museum in page["museums"]]
    assert len(refs) == len(set(refs)) == 1246 and usable[:539] == [11] * 539 and 11 not in usable[539:]
    found = get("/museums", q="dinan")["museums"][0]
    assert found["states"][:3] == ["usable", "no_data", "no_data"] and found["totals"][:3] == [25355, None, None]
    assert len(found["free"]) == 11 and found["free"][1] is None


def test_wall_filters(get):
    page = get("/museums", region="bretagne", domain="beaux arts", complete="true", limit=200)
    assert 0 < page["total"] == len(page["museums"]) < 40
    assert all(m["region"] == "Bretagne" and "Beaux-arts" in m["domains"] and m["usable_years"] == 11 for m in page["museums"])
    assert get("/museums", complete="false")["total"] == 1246 - 539
    meta = get("/meta")
    assert sum(row["museums"] for row in meta["regions"]) == 1246
    for row in meta["domains"]:
        assert get("/museums", domain=row["name"])["total"] == row["museums"]
    assert get("/museums", 422, region="Atlantide")["detail"]["code"] == "unknown_filter"


@pytest.mark.parametrize(("query", "ref", "in_file"), [
    ("aquarium", "7511201", "musée national de l'histoire et des cultures de l'immigration"), ("cultures taurines", "3018907", "musée du vieux Nîmes"),
    ("arts du cognac", "1610202", "musée municipal du Cognac"), ("jardin hiver", "5763101", "musée de la faïence et des techniques faïencières"),
    ("uniforme", "1307901", "musée de la Légion étrangère"), ("cornec", "2926101", "écomusée des monts d'Arrée"),
    ("chaume", "4417501", "musées du parc naturel régional de Brière"), ("atelier rodin", "9204802", "musée Rodin")])
def test_search_finds_the_name_of_the_place(get, query, ref, in_file):
    found = {museum["ref"]: museum for museum in get("/museums", q=query)["museums"]}
    assert found[ref]["file_name"] == in_file == get(f"/museums/{ref}")["file_name"] and not found[ref]["show_ref"]
    assert ref in {museum["ref"] for museum in get("/museums", q=in_file)["museums"]}


# ------------------------------------------------------------------ musées comparables
def test_similar(get):
    answer = get(f"/museums/{CONCARNEAU}/similar", limit=50)
    assert answer["criteria"] == {"shared_domains_min": 1, "size_ratio_max": 2, "size_year": "last_shared_year", "linked_excluded": True,
                                  "sort": ["shared_years", "size_ratio"]}
    assert answer["empty_because"] is None and answer["total"] >= len(answer["museums"]) and CARNAC in {m["ref"] for m in answer["museums"]}
    for found in answer["museums"]:
        pair = get("/compare", a=CONCARNEAU, b=found["ref"])
        assert pair["comparability"] == {"year": found["last_shared_year"], "size_ratio": found["size_ratio"], "similar_size": True,
                                         "shared_domains": found["shared_domains"]}
        assert pair["coverage"]["shared"] == found["shared_years"] and found["shared_domains"] and found["size_ratio"] <= 2
        assert found["total"] == next(y["total"] for y in pair["b"]["years"] if y["year"] == found["last_shared_year"])
    order = [(-m["shared_years"], m["size_ratio"]) for m in answer["museums"]]
    assert order == sorted(order) and CONCARNEAU not in {m["ref"] for m in answer["museums"]}
    assert [m["ref"] for m in get(f"/museums/{CONCARNEAU}/similar")["museums"]] == [m["ref"] for m in answer["museums"]][:12]


def test_similar_is_symmetric_and_never_related(get):
    assert CONCARNEAU in {m["ref"] for m in get(f"/museums/{CARNAC}/similar", limit=50)["museums"]}
    for ref in ("7510508", "2505607", "7511202", "4205202"):
        related = {row["ref"] for y in get(f"/museums/{ref}")["years"] for entry in y["perimeter"] for row in entry["with"]}
        assert related and not related & {m["ref"] for m in get(f"/museums/{ref}/similar", limit=50)["museums"]}


def test_similar_without_domain(get):
    answer = get("/museums/5746303/similar")
    assert answer["museums"] == [] and answer["empty_because"] == "no_domain"


def test_free_choice_mentions_the_size_gap(get):
    answer = get("/compare", a=CONCARNEAU, b="7510106")
    assert "different_size" in answer["warnings"] and answer["comparability"]["size_ratio"] > 100


# ------------------------------------------------------------------ CSV
def test_csv(client):
    answer = client.get(f"{API}/compare.csv", params={"a": CONCARNEAU, "b": BREST})
    assert answer.headers["content-type"] == "text/csv; charset=utf-8" and answer.text.startswith("\ufeffref,")
    assert answer.headers["content-disposition"] == f'attachment; filename="musees-en-regard-{CONCARNEAU}-{BREST}.csv"'
    rows = list(csv.DictReader(io.StringIO(answer.text.removeprefix("\ufeff"))))
    assert len(rows) == 22 and [row["year"] for row in rows[:2]] == ["2014", "2014"]
    last = rows[-2]
    assert (last["ref"], last["total"], last["free"], last["paid"], last["free_share_pct"], last["shared"], last["state"]) == (
        CONCARNEAU, "42814", "18487", "24327", "43.2", "true", "usable")
    empty = next(row for row in rows if row["ref"] == BREST and row["year"] == "2022")
    assert (empty["state"], empty["missing"], empty["total"], empty["shared"]) == ("no_data", "no_row", "", "false")
    assert last["source"] == "Ministère de la Culture, Licence Ouverte, fichier du 2026-12-28"


def test_csv_tells_absences_and_perimeter(client):
    def rows(a, b):
        text = client.get(f"{API}/compare.csv", params={"a": a, "b": b}).text.removeprefix("\ufeff")
        return {(row["ref"], row["year"]): row for row in csv.DictReader(io.StringIO(text))}
    found = rows(DINAN, "7510508")
    assert (found[DINAN, "2015"]["missing"], found[DINAN, "2015"]["workbook_code"]) == ("published_zero", "closed")
    assert found["7510508", "2022"]["perimeter"] == "probable:grouping:main:7510502+7510503+7511609"
    assert found["7510508", "2021"]["name"].startswith("Galerie d'Anatomie") and found["7510508", "2022"]["name"].startswith("muséum")


def test_workbook_total_is_only_cited(get, year, client):
    """Le nombre du classeur est dit dans l'année vide, et nulle part ailleurs."""
    assert year(CATACOMBES, 2015)["missing"] == {"reason": "no_row", "workbook": "number", "workbook_total": 505085}
    assert year("6938602", 2015)["missing"] == {"reason": "published_zero", "workbook": "number", "workbook_total": None}
    answer = get("/compare", a=CATACOMBES, b=CRYPTE)
    assert answer["shared_years"] == [2024] and answer["coverage"] == {"shared": 1, "total": 11} and answer["evolution"] is None
    assert answer["a"]["years"][1]["missing"]["workbook_total"] == 505085 and answer["a"]["years"][1]["total"] is None
    assert get(f"/museums/{CATACOMBES}")["usable_years"] == sum(found["state"] == "usable" for found in answer["a"]["years"])
    get("/compare", 422, a=CATACOMBES, b=CRYPTE, from_=2015, to=2024)
    text = client.get(f"{API}/compare.csv", params={"a": CATACOMBES, "b": CRYPTE}).text
    assert ",2015,false,no_data,no_row,number,,,,,," in text and "505085" not in text


def test_links_shared_before_1_0_1_are_not_revised(get):
    """Empreintes servies par la version 1.0.0, avec et sans nombre du classeur."""
    for a, b, revision in ((CONCARNEAU, CARNAC, "0aa4ab8bb94b"), (CATACOMBES, CRYPTE, "5bb0bddd7cf0"), ("6938602", DINAN, "b79647f43fbc")):
        assert get("/compare", a=a, b=b)["revision"] == revision


def test_csv_cannot_run_a_formula():
    assert [features.safe(text) for text in ("=1+1", "+a", "-a", "@a", "musée", "")] == ["'=1+1", "'+a", "'-a", "'@a", "musée", ""]


# ------------------------------------------------------------------ contrat
def test_meta(get):
    meta = get("/meta")
    assert (meta["museums"], meta["complete_museums"], meta["rows"], meta["sample"], meta["stale"]) == (1246, 539, 12292, True, False)
    assert meta["files"]["attendance"]["published_at"] == "2026-12-28T18:03:48Z"
    assert set(meta["files"]) == {"attendance", "catalogue", "workbook"} and all(row["page"].startswith("https://www.data.gouv.fr/")
                                                                                for row in meta["files"].values())
    assert meta["rules"] == {"share_break_pts": 50, "size_ratio_max": 2, "stale_after_days": 14, "disrupted_years": [2020, 2021]}
    assert meta["groupings"] == {"proven": 16, "probable": 10, "checked_through": 2024, "to_review": 0}
    # L'évolution du total national n'est pas publiée : elle mélange fréquentation et périmètre.
    assert set(meta["findings"]["since_2019"]) == {"from", "to", "museums", "lower", "lower_pct", "median_change_pct"}


def test_health(client):
    answer = client.get("/health").json()
    assert set(answer) == {"status", "version", "data"} and answer["status"] == "ok"
    assert answer["data"] == {"snapshot": answer["data"]["snapshot"], "extracted_at": "2026-12-31T11:00:00+00:00", "stale": False}


@pytest.mark.parametrize("path", ["/meta", "/museums", f"/museums/{CONCARNEAU}", f"/museums/{CONCARNEAU}/similar",
                                  f"/compare?a={CONCARNEAU}&b={CARNAC}", f"/compare.csv?a={CONCARNEAU}&b={CARNAC}"])
def test_no_snapshot(data, path):
    client = TestClient(app)
    answer = client.get(API + path)
    assert answer.status_code == 503 and answer.json()["detail"]["code"] == "no_snapshot" and answer.headers["cache-control"] == "no-store"
    assert client.get("/health").json()["data"] is None


def test_refusals(get):
    assert get("/museums/9999999", 404)["detail"] == {"code": "unknown_museum", "message": "Musée inconnu : 9999999", "unknown": ["9999999"]}
    # Un musée disparu n'empêche pas d'afficher l'autre : la réponse dit lequel manque.
    assert get("/compare", 404, a=CONCARNEAU, b="9999999")["detail"]["unknown"] == ["9999999"]
    assert get("/compare", 422, a=CONCARNEAU, b=CONCARNEAU)["detail"]["code"] == "same_museum"
    assert get("/compare", 422, a=CONCARNEAU)["detail"] == {"code": "invalid_parameter", "message": "Field required", "parameter": "b"}
    assert get("/compare", 422, **PAIR, from_=2024, to=2014)["detail"]["code"] == "invalid_period"
    for path, params in (("/museums/abc", {}), ("/museums", {"limit": 0}), ("/museums", {"limit": 201}), ("/museums", {"offset": -1}),
                         ("/museums", {"q": "x" * 81}), (f"/museums/{CONCARNEAU}/similar", {"limit": 51})):
        assert get(path, 422, **params)["detail"]["code"] == "invalid_parameter"


def test_cache(client):
    for path in (f"/museums/{CONCARNEAU}", "/museums?q=brest", f"/compare?a={CONCARNEAU}&b={CARNAC}", f"/compare.csv?a={CONCARNEAU}&b={CARNAC}"):
        first = client.get(API + path)
        assert first.headers["cache-control"] == "public, max-age=300"
        again = client.get(API + path, headers={"If-None-Match": f'W/{first.headers["etag"]}'})
        assert again.status_code == 304 and not again.content
    assert client.get(f"{API}/meta").headers["cache-control"] == "no-cache"
    assert client.get(f"{API}/museums?q=brest").headers["etag"] != client.get(f"{API}/museums?q=dinan").headers["etag"]


def test_every_answer_matches_its_schema(client):
    """Les réponses sont écrites directement : le modèle publié doit rester exact."""
    refs = [museum["ref"] for offset in range(0, 1246, 200) for museum in client.get(f"{API}/museums?limit=200&offset={offset}").json()["museums"]]
    for ref in [*refs[::30], MONTFORT, "7510508", "7218102", "5746303", "5618101"]:
        features.Museum.model_validate(client.get(f"{API}/museums/{ref}").json())
        features.Similar.model_validate(client.get(f"{API}/museums/{ref}/similar").json())
        if ref != CONCARNEAU:
            features.Comparison.model_validate(client.get(f"{API}/compare?a={CONCARNEAU}&b={ref}").json())
    features.Wall.model_validate(client.get(f"{API}/museums").json())
    features.Meta.model_validate(client.get(f"{API}/meta").json())


def test_openapi(client):
    schema = client.get("/api/openapi.json").json()
    assert schema["servers"] == [{"url": "/projects/musees-en-regard/"}]
    assert set(schema["paths"]) == {"/health", *(API + path for path in (
        "/meta", "/museums", "/museums/{ref}", "/museums/{ref}/similar", "/compare", "/compare.csv"))}
