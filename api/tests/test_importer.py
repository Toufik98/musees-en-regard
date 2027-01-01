"""Import : contrat du producteur, répétition, reprise, source abîmée, bascule et retour en arrière. C15."""
import csv
import gzip
import io
import json
import re
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import openpyxl
import pytest
from conftest import API, CONCARNEAU, NOW, ORIGINALS, sample, settings
from fastapi.testclient import TestClient

from app import features, importer
from app.main import app


def content(folder: Path) -> dict[str, bytes]:
    return {str(file.relative_to(folder)): file.read_bytes() for file in folder.rglob("*") if file.is_file() and file.name != "meta.json"}


def meta(folder: Path) -> dict:
    return json.loads((folder / "current/meta.json").read_text())


def current(folder: Path) -> Path:
    return (folder / "current").resolve()


def line(ref: str, year: int) -> str:
    return next(line for line in ORIGINALS["attendance"].decode().splitlines() if line.startswith(ref) and f";{year};" in line)


@pytest.fixture(scope="module")
def ready(tmp_path_factory, server):
    folder = tmp_path_factory.mktemp("ready")
    server.reset()
    with pytest.MonkeyPatch.context() as patch:
        settings(patch, server)
        importer.publish(folder, NOW)
    return folder


@pytest.fixture
def served(data, producer, ready):
    shutil.copytree(ready, data, symlinks=True, dirs_exist_ok=True)
    return data


def test_c15_twice(served, producer):
    """Deux imports de suite : mêmes fichiers, et rien n'est retéléchargé."""
    first, before = current(served), content(served / "current")
    importer.publish(served, NOW + timedelta(days=7))
    assert current(served) != first and content(served / "current") == before
    assert [name for name, etag in producer.requests if etag] == ["attendance", "catalogue", "workbook"]
    assert meta(served)["checked_at"] == "2027-01-07T11:00:00+00:00"
    assert {source["fetched_at"] for source in meta(served)["sources"].values()} == {"2026-12-31T11:00:00+00:00"}
    importer.publish(served, NOW + timedelta(days=14))
    assert len(list(served.glob("[0-9]*Z"))) == 2 and not list(served.glob("*.partial"))


def test_c15_full_extract_twice(data, monkeypatch):
    monkeypatch.setenv("SOURCE_URL", "sample")
    for _ in range(2):
        importer.publish(data, NOW)
        assert (meta(data)["rows"], meta(data)["museums"], meta(data)["sample"]) == (12292, 1246, True)


def test_new_values_are_served(served, producer):
    client = TestClient(app)
    url = f"{API}/compare?a={CONCARNEAU}&b=5603401"
    before = client.get(url)
    producer.edit(";2024;24327;18487;42814;", ";2024;24327;18488;42815;")
    importer.publish(served, NOW + timedelta(days=7))
    after = client.get(url)
    assert after.json()["a"]["years"][-1]["total"] == 42815
    assert after.json()["revision"] != before.json()["revision"] and after.headers["etag"] != before.headers["etag"]


def test_revision_survives_an_import_without_change(served, monkeypatch):
    client, url = TestClient(app), f"{API}/compare?a={CONCARNEAU}&b=5603401"
    before = client.get(url).json()
    importer.publish(served, NOW + timedelta(days=7))
    after = client.get(url).json()
    assert after["revision"] == before["revision"] and after["poster"]["checked_at"] != before["poster"]["checked_at"]


def test_new_year(served, producer):
    """2025 paraît : douze années, et les regroupements ne sont relus que jusqu'en 2024."""
    rows = [row.replace(";2024;", ";2025;") for row in ORIGINALS["attendance"].decode().splitlines() if ";2024;" in row]
    producer.files["attendance"] += ("\n".join(rows) + "\n").encode()
    importer.publish(served, NOW + timedelta(days=7))
    answer = TestClient(app).get(f"{API}/compare?a={CONCARNEAU}&b=5603401").json()
    assert answer["coverage"] == {"shared": 12, "total": 12} and answer["evolution"]["to"] == 2025
    assert meta(served)["groupings"]["checked_through"] == 2024
    assert TestClient(app).get(f"{API}/meta").json()["findings"]["since_2019"]["to"] == 2025


def test_personal_columns_are_never_written(served):
    for file in served.rglob("*"):
        if file.is_file():
            raw = file.read_bytes()
            assert b"SECRET" not in (gzip.decompress(raw) if file.suffix == ".gz" else raw)


def test_short_outage_is_retried(data, producer):
    producer.failures = {1: 503, 2: "cut", 4: 429}
    importer.publish(data, NOW)
    assert meta(data)["rows"] > 400


@pytest.mark.parametrize("failure", [403, 404, 500, 503, "cut"])
def test_outage_keeps_the_snapshot(served, producer, failure):
    before, files = current(served), content(served / "current")
    producer.files["attendance"] += b"\n"
    producer.failures = {"all": failure}
    with pytest.raises((OSError, ValueError)):
        importer.publish(served, NOW)
    assert len(producer.requests) == (1 if failure in (403, 404) else 3)
    assert current(served) == before and content(before) == files and not list(served.glob("*.partial"))
    assert TestClient(app).get(f"{API}/museums/{CONCARNEAU}").status_code == 200


def test_outage_becomes_visible(served, producer, monkeypatch):
    """Alerte dans /health plus de 14 jours après la dernière vérification réussie."""
    client = TestClient(app)
    for days, stale in ((14, False), (15, True)):
        monkeypatch.setattr(features, "now", lambda days=days: NOW + timedelta(days=days))
        assert client.get("/health").json()["data"]["stale"] is stale
        assert client.get(f"{API}/meta").json()["stale"] is stale


def test_other_site_is_refused(data, producer):
    producer.target = producer.url.replace("127.0.0.1", "localhost").removesuffix("/r") + "/files/{}"
    with pytest.raises(ValueError, match="autre site"):
        importer.publish(data, NOW)


def test_c15_interrupted(served, monkeypatch):
    before = current(served)

    def interrupted(*_):
        raise KeyboardInterrupt
    with monkeypatch.context() as patch:
        patch.setattr(importer, "check", interrupted)
        with pytest.raises(KeyboardInterrupt):
            importer.publish(served, NOW)
    assert current(served) == before and not list(served.glob("*.partial"))
    (served / "20270101T000000Z.partial").mkdir()  # laissé par une coupure de courant
    importer.publish(served, NOW)
    assert current(served) != before and not list(served.glob("*.partial"))


def lose(rows: int):
    def edit(producer):
        lines = producer.files["attendance"].splitlines(keepends=True)
        producer.files["attendance"] = b"".join(lines[:-rows])
    return edit


def lose_a_year(producer):
    lines = producer.files["attendance"].decode().splitlines(keepends=True)
    kept = [row for number, row in enumerate(lines) if ";2015;" not in row or number % 10]
    producer.files["attendance"] = "".join(kept).encode()
    assert len(lines) - len(kept) <= 0.01 * len(lines) + 1


def blank(producer):
    lines = producer.files["attendance"].decode().splitlines()
    for number in range(1, len(lines), 20):
        cells = lines[number].split(";")
        cells[12:15] = "0", "0", "0"
        lines[number] = ";".join(cells)
    producer.files["attendance"] = "\n".join(lines).encode()


def whole(name: str, raw: bytes):
    return lambda producer: producer.files.update({name: raw})


BAD = {
    "lignes perdues": lose(20), "une année amputée": lose_a_year, "valeurs effacées": blank, "vide": whole("attendance", b""),
    "page d'erreur": whole("attendance", b"<html>maintenance</html>"), "autre encodage": whole("attendance", "é;è".encode("latin-1")),
    "fichier répété": lambda p: p.files.update(attendance=p.files["attendance"] + b"".join(p.files["attendance"].splitlines(True)[1:])),
}
HTML = b"<!DOCTYPE html><html><body>maintenance</body></html>"


def first_lines(name: str, count: int):
    return lambda producer: producer.files.update({name: b"".join(ORIGINALS[name].splitlines(keepends=True)[:count])})


def fail(name: str, failure):
    return lambda producer: producer.failures.update({name: failure})


def small_workbook(producer):
    book = openpyxl.load_workbook(io.BytesIO(ORIGINALS["workbook"]))
    book.worksheets[0].delete_rows(10, 500)
    raw = io.BytesIO()
    book.save(raw)
    producer.files["workbook"] = raw.getvalue()


def lose_ten_percent(producer):
    lines = ORIGINALS["catalogue"].splitlines(keepends=True)
    producer.files["catalogue"] = b"".join(lines[:-len(lines) // 10 - 1])


def edit_catalogue(change):
    def edit(producer):
        rows = list(csv.DictReader(io.StringIO(ORIGINALS["catalogue"].decode("utf-8-sig")), delimiter="|"))
        text = io.StringIO()
        writer = csv.DictWriter(text, rows[0], delimiter="|")
        writer.writeheader()
        writer.writerows(row | change(row) for row in rows)
        producer.files["catalogue"] = text.getvalue().encode()
    return edit


def empty_years(producer):
    """Classeur bien formé, mêmes musées, mais plus rien en 2015."""
    book = openpyxl.load_workbook(io.BytesIO(ORIGINALS["workbook"]))
    sheet = book.worksheets[0]
    column = [str(cell.value) for cell in sheet[1]].index("2015") + 1
    for line in range(2, sheet.max_row + 1):
        sheet.cell(line, column).value = None
    raw = io.BytesIO()
    book.save(raw)
    producer.files["workbook"] = raw.getvalue()


SECONDARY = {
    "muséofile domaines vides": ("catalogue", edit_catalogue(lambda row: {"Domaine_thematique": ""})),
    "muséofile villes vides": ("catalogue", edit_catalogue(lambda row: {"Ville": " "})),
    "muséofile identifiants réécrits": ("catalogue", edit_catalogue(lambda row: {"Identifiant": row["Identifiant"].replace("M", "MUSEO-")})),
    "classeur année vide": ("workbook", empty_years),
    "muséofile vide": ("catalogue", whole("catalogue", b"")), "muséofile html": ("catalogue", whole("catalogue", HTML)),
    "muséofile sans colonne": ("catalogue", whole("catalogue", b"Identifiant|Ville\nM1|X\n")),
    "muséofile incomplet": ("catalogue", first_lines("catalogue", 20)), "muséofile amputé": ("catalogue", lose_ten_percent),
    "muséofile 404": ("catalogue", fail("catalogue", 404)), "muséofile 503": ("catalogue", fail("catalogue", 503)),
    "muséofile coupé": ("catalogue", fail("catalogue", "cut")),
    "classeur vide": ("workbook", whole("workbook", b"")), "classeur html": ("workbook", whole("workbook", HTML)),
    "classeur abîmé": ("workbook", whole("workbook", b"PK\x03\x04")), "classeur incomplet": ("workbook", small_workbook),
    "classeur 404": ("workbook", fail("workbook", 404)), "classeur 503": ("workbook", fail("workbook", 503)),
    "classeur coupé": ("workbook", fail("workbook", "cut")),
}


@pytest.mark.parametrize(("name", "edit"), SECONDARY.values(), ids=SECONDARY)
def test_bad_secondary_source_does_not_hold_attendance_back(name, edit, served, producer, capsys):
    """Muséofile et le classeur complètent la fréquentation : celui en service est repris, avec son ETag et ses dates."""
    good, kept = meta(served)["sources"][name], (served / f"current/sources/{name}.csv.gz").read_bytes()
    client = TestClient(app)
    domains = client.get(f"{API}/museums/{CONCARNEAU}").json()["domains"]
    producer.edit(";2024;24327;18487;42814;", ";2024;24327;18488;42815;")
    edit(producer)
    producer.modified = "Mon, 04 Jan 2027 18:00:00 GMT"
    capsys.readouterr()
    for week in (1, 2, 3):  # deux instantanés gardés : la copie doit passer de l'un à l'autre
        importer.publish(served, NOW + timedelta(weeks=week))
        assert meta(served)["sources"][name] == good and (served / f"current/sources/{name}.csv.gz").read_bytes() == kept
        journal = capsys.readouterr().err.splitlines()
        assert len(journal) == 1 and journal[0].startswith(f"source « {name} » du producteur inutilisable (")
        assert (f"--accept {name}" in journal[0]) == ("(Refused : " in journal[0])
        assert "copie du 2026-12-28T18:03:48+00:00 gardée, vérifiée pour la dernière fois le 2026-12-31T11:00:00+00:00" in journal[0]
    museum, files = client.get(f"{API}/museums/{CONCARNEAU}").json(), client.get(f"{API}/meta").json()["files"]
    assert museum["years"][-1]["total"] == 42815 and museum["domains"] == domains
    assert files[name]["published_at"] == "2026-12-28T18:03:48Z" and files["attendance"]["published_at"] == "2027-01-04T18:00:00Z"
    producer.files[name], producer.failures = ORIGINALS[name], {}
    producer.requests.clear()
    importer.publish(served, NOW + timedelta(weeks=4))
    assert dict(producer.requests)[name] == good["etag"] and not capsys.readouterr().err  # bon ETag redemandé, réponse 304
    assert meta(served)["sources"][name] == good | {"checked_at": "2027-01-28T11:00:00+00:00"}


class FullProducer:
    """Muséofile entier, 1 215 fiches, dont on retire des lignes : les seuils ne se voient pas sur un petit extrait."""

    def __init__(self, monkeypatch):
        monkeypatch.setenv("SOURCE_URL", "http://127.0.0.1:1")
        monkeypatch.setattr(importer, "download", lambda url, *_: (self.files[url.rsplit("/", 1)[-1]], {"etag": None, "last_modified": None}))
        monkeypatch.setattr(importer, "REDUCE", dict.fromkeys(importer.RESOURCES, lambda raw: raw))
        self.files = {importer.RESOURCES[name]: sample(name) for name in importer.RESOURCES}

    def keep(self, chosen) -> None:
        lines = sample("catalogue").decode().splitlines()
        self.files[importer.RESOURCES["catalogue"]] = "\n".join([lines[0], *chosen(lines[1:])]).encode()


@pytest.fixture
def full(data, monkeypatch):
    producer = FullProducer(monkeypatch)
    importer.publish(data, NOW)
    return producer


def fiches(data) -> int:
    return meta(data)["catalogue"]


@pytest.mark.parametrize("gone", [12, 13, 18, 58])
def test_grouped_removal_from_the_catalogue_is_accepted(gone, full, data, capsys):
    """Douze fiches retirées d'un coup figeaient Muséofile, alors que dix-huit musées ont fermé dans la seule année 2023."""
    full.keep(lambda lines: lines[gone:])
    importer.publish(data, NOW + timedelta(weeks=1))
    assert fiches(data) == 1215 - gone and not capsys.readouterr().err


def test_catalogue_may_shrink_below_the_first_minimum(full, data, capsys):
    """Le minimum absolu ne vaut que pour un premier import : sinon, des retraits lents finiraient sans issue."""
    for week in range(1, 4):
        full.keep(lambda lines, week=week: lines[40 * week:])
        importer.publish(data, NOW + timedelta(weeks=week))
    assert fiches(data) == 1095 < importer.MINIMUM["catalogue"] and not capsys.readouterr().err


def run(monkeypatch, *arguments: str) -> None:
    monkeypatch.setattr("sys.argv", ["importer", *arguments])
    importer.main()


def test_lost_catalogue_can_be_accepted_once(full, data, monkeypatch, capsys):
    """133 musées fermés, retirés en une fois : refusé, puis accepté à la main ; le contrôle revient dès l'import suivant."""
    full.keep(lambda lines: lines[133:])
    for source in ((), ("--accept", "workbook")):
        run(monkeypatch, *source)
        assert fiches(data) == 1215 and "--accept catalogue" in capsys.readouterr().err
    run(monkeypatch, "--accept", "catalogue")
    assert fiches(data) == 1082 and not capsys.readouterr().err
    run(monkeypatch)
    assert fiches(data) == 1082 and not capsys.readouterr().err
    full.keep(lambda lines: lines[400:])
    run(monkeypatch)
    assert fiches(data) == 1082 and "--accept catalogue" in capsys.readouterr().err


def test_lost_workbook_can_be_accepted(served, producer, monkeypatch, capsys):
    empty_years(producer)
    run(monkeypatch)
    assert "--accept workbook" in capsys.readouterr().err
    run(monkeypatch, "--accept", "workbook")
    assert not capsys.readouterr().err and meta(served)["sources"]["workbook"]["fetched_at"] != "2026-12-31T11:00:00+00:00"


@pytest.mark.parametrize("name", ["lignes perdues", "une année amputée", "valeurs effacées"])
def test_lost_attendance_can_be_accepted(name, served, producer, monkeypatch):
    before = current(served)
    BAD[name](producer)
    for source in ((), ("--accept", "catalogue")):
        with pytest.raises(ValueError, match="--accept attendance"):
            run(monkeypatch, *source)
    assert current(served) == before
    run(monkeypatch, "--accept", "attendance")
    accepted = meta(served)["usable"], meta(served)["rows"]
    run(monkeypatch)
    assert current(served) != before and (meta(served)["usable"], meta(served)["rows"]) == accepted


@pytest.mark.parametrize("name", ["vide", "page d'erreur", "autre encodage", "sans ligne"])
def test_accepting_does_not_take_an_unreadable_attendance(name, served, producer, monkeypatch):
    before = current(served)
    (BAD | {"sans ligne": first_lines("attendance", 1)})[name](producer)
    with pytest.raises(ValueError):
        run(monkeypatch, "--accept", "attendance")
    assert current(served) == before and not list(served.glob("*.partial"))


@pytest.mark.parametrize("name", ["muséofile vide", "muséofile html", "muséofile sans colonne", "muséofile sans ligne", "muséofile 503",
                                  "classeur abîmé", "classeur sans ligne"])
def test_accepting_does_not_take_an_unreadable_secondary_source(name, served, producer, monkeypatch):
    def no_museum(producer):
        book = openpyxl.load_workbook(io.BytesIO(ORIGINALS["workbook"]))
        book.worksheets[0].delete_rows(2, 5000)
        raw = io.BytesIO()
        book.save(raw)
        producer.files["workbook"] = raw.getvalue()

    source, edit = (SECONDARY | {"muséofile sans ligne": ("catalogue", first_lines("catalogue", 1)),
                                 "classeur sans ligne": ("workbook", no_museum)})[name]
    kept = (served / f"current/sources/{source}.csv.gz").read_bytes()
    edit(producer)
    run(monkeypatch, "--accept", source)
    assert (served / f"current/sources/{source}.csv.gz").read_bytes() == kept


@pytest.mark.parametrize("arguments", [["--accept"], ["--accept", "museofile"], ["--accept", "catalogue", "workbook"]])
def test_accept_takes_one_known_source(arguments, served, producer, monkeypatch):
    with pytest.raises(SystemExit):
        run(monkeypatch, *arguments)
    assert not producer.requests


def test_meta_gives_the_age_of_each_source(served, producer):
    """La date d'une source n'avance pas quand elle n'est pas vérifiée. Celle de la fréquentation reste celle de l'ensemble."""
    client = TestClient(app)
    first, second = "2026-12-31T11:00:00Z", "2027-01-07T11:00:00Z"
    producer.failures = {"catalogue": 404}
    importer.publish(served, NOW + timedelta(weeks=1))
    answer = client.get(f"{API}/meta").json()
    assert {name: file["checked_at"] for name, file in answer["files"].items()} == {"attendance": second, "catalogue": first, "workbook": second}
    assert answer["checked_at"] == second and {file["fetched_at"] for file in answer["files"].values()} == {first}
    found = meta(served)  # un instantané de la 1.0.3 n'a pas de date par source : son import les avait toutes vérifiées
    for source in found["sources"].values():
        del source["checked_at"]
    (served / "current/meta.json").write_text(json.dumps(found))
    assert {file["checked_at"] for file in client.get(f"{API}/meta").json()["files"].values()} == {second}


def test_slow_source_leaves_time_to_the_next(served, producer, monkeypatch, capsys):
    """Muséofile au compte-gouttes : le classeur, sain, est quand même vérifié."""
    monkeypatch.setattr(importer, "MAX_SECONDS", 1)
    producer.failures = {"catalogue": "slow"}
    importer.publish(served, NOW + timedelta(weeks=1))
    sources = meta(served)["sources"]
    assert (sources["catalogue"]["checked_at"], sources["workbook"]["checked_at"]) == ("2026-12-31T11:00:00+00:00", "2027-01-07T11:00:00+00:00")
    assert len(capsys.readouterr().err.splitlines()) == 1


def test_both_secondary_sources_down(served, producer, capsys):
    producer.failures = {"catalogue": 503, "workbook": 404}
    before = content(served / "current")
    importer.publish(served, NOW)
    assert content(served / "current") == before and len(capsys.readouterr().err.splitlines()) == 2


def test_slow_secondary_source_is_dropped_in_time(served, producer, monkeypatch):
    """Un envoi au compte-gouttes ne retient pas la fréquentation jusqu'à l'arrêt de la tâche."""
    monkeypatch.setattr(importer, "MAX_SECONDS", 1)
    producer.failures, started = {"workbook": "slow"}, time.monotonic()
    importer.publish(served, NOW)
    assert time.monotonic() - started < 4


def test_copy_kept_from_an_older_version(served, producer, capsys):
    """Un instantané écrit avant « checked_at » par source : la date de sa vérification en tient lieu."""
    found = meta(served)
    for source in found["sources"].values():
        source.pop("checked_at", None)
    (served / "current/meta.json").write_text(json.dumps(found))
    producer.failures = {"catalogue": 503}
    importer.publish(served, NOW + timedelta(weeks=1))
    assert meta(served)["sources"]["catalogue"]["checked_at"] == "2026-12-31T11:00:00+00:00"
    assert "dernière fois le 2026-12-31T11:00:00+00:00" in capsys.readouterr().err


@pytest.mark.parametrize("name", ["catalogue", "workbook"])
@pytest.mark.parametrize("edit", [lambda name: whole(name, HTML), lambda name: fail(name, 503)], ids=["html", "503"])
def test_bad_secondary_source_without_a_good_copy_stops_the_import(name, edit, data, producer, monkeypatch):
    """Premier import, extrait de l'image ou copie abîmée : rien à reprendre, donc échec et rien de publié."""
    errors = (ValueError, OSError)
    edit(name)(producer)
    with pytest.raises(errors):
        importer.publish(data, NOW)
    assert not list(data.glob("[0-9]*"))
    with monkeypatch.context() as patch:
        patch.setenv("SOURCE_URL", "sample")
        importer.publish(data, NOW)
    with pytest.raises(errors):
        importer.publish(data, NOW)
    producer.reset()
    importer.publish(data, NOW)
    file, before = data / f"current/sources/{name}.csv.gz", current(data)
    altered = gzip.compress(gzip.decompress(file.read_bytes()) + b"X,X,X" + b",X,X" * (name == "workbook") + b"\n")
    edit(name)(producer)
    for damage in (b"x", altered):
        file.write_bytes(damage)
        with pytest.raises(errors):
            importer.publish(data, NOW)
    assert current(data) == before and not list(data.glob("*.partial"))


def test_bad_attendance_stops_the_import_even_without_the_others(served, producer):
    before = current(served)
    producer.failures = {"catalogue": 503, "workbook": 503}
    producer.files["attendance"] = HTML
    with pytest.raises(ValueError):
        importer.publish(served, NOW)
    assert current(served) == before


@pytest.mark.parametrize("edit", BAD.values(), ids=BAD)
def test_bad_source_keeps_the_snapshot(served, producer, edit):
    before = current(served)
    edit(producer)
    with pytest.raises(ValueError):
        importer.publish(served, NOW)
    assert current(served) == before and not list(served.glob("*.partial"))


def test_first_import_needs_a_complete_file(data, producer, monkeypatch):
    """Sans instantané à comparer, des minimums absolus."""
    monkeypatch.setattr(importer, "MINIMUM", importer.MINIMUM | {"rows": 12_000})
    with pytest.raises(ValueError, match="incomplet"):
        importer.publish(data, NOW)
    assert TestClient(app).get("/health").json()["data"] is None


def test_oversized_file(data, producer, monkeypatch):
    monkeypatch.setattr(importer, "MAX_BYTES", 1000)
    with pytest.raises(ValueError, match="trop"):
        importer.publish(data, NOW)


@pytest.mark.parametrize("damage", [lambda raw: b"x", lambda raw: raw[:500], lambda raw: raw[:50] + b"xxxx" + raw[54:]])
def test_damaged_source_is_downloaded_again(served, producer, damage):
    file = served / "current/sources/attendance.csv.gz"
    file.write_bytes(damage(file.read_bytes()))
    importer.publish(served, NOW)
    assert producer.requests[0] == ("attendance", None) and producer.requests[1][1]


def test_changed_grouping_is_reported(served, producer):
    """Une valeur révisée chez un musée regroupé ne bloque pas l'import, mais se voit dans le bilan."""
    assert meta(served)["groupings"]["to_review"] == 0
    row = line("2903801", 2016)
    paid, free, total = map(int, row.split(";")[12:15])
    producer.edit(row, row.replace(f";{paid};{free};{total};", f";{paid + 1};{free};{total + 1};"))
    importer.publish(served, NOW)
    assert meta(served)["groupings"]["to_review"] == 1


def test_sample_and_producer_are_not_mixed(served, producer, monkeypatch):
    monkeypatch.setenv("SOURCE_URL", "sample")
    importer.publish(served, NOW)
    producer.requests.clear()
    monkeypatch.setenv("SOURCE_URL", producer.url)
    importer.publish(served, NOW)
    assert [etag for _, etag in producer.requests] == [None] * 3 and meta(served)["sample"] is False


def test_two_imports_wait_for_each_other(served):
    """Tant qu'un autre import ou un retour en arrière tient le verrou, rien ne commence."""
    before = current(served)
    with ThreadPoolExecutor() as pool:
        with importer.exclusive(served):
            waiting = [pool.submit(importer.publish, served, NOW) for _ in range(2)]
            with pytest.raises(TimeoutError):
                waiting[0].result(timeout=0.5)
            assert current(served) == before and not list(served.glob("*.partial"))
        assert [found.result()["rows"] for found in waiting] == [meta(served)["rows"]] * 2
    assert len(list(served.glob("[0-9]*Z"))) == 2


def test_server_mode_writes_only_in_its_folder(served, monkeypatch):
    """Sur le serveur, run-jobs fournit un dossier vide et bascule lui-même."""
    before, target = current(served), served / "20270101T000000Z.partial"
    target.mkdir()
    monkeypatch.setenv("SNAPSHOT", str(target))
    monkeypatch.setattr("sys.argv", ["importer"])
    importer.main()
    assert current(served) == before and {file.name for file in target.iterdir()} == {"meta.json", "museums.json", "sources"}


def test_restore(served):
    first = current(served).name
    importer.publish(served, NOW)
    second = current(served).name
    assert importer.restore(served) == first
    assert TestClient(app).get("/health").json()["data"]["snapshot"] == first
    for damage in (lambda file: file.write_bytes(b"x"), lambda file: file.unlink()):
        damage(served / second / "museums.json")
        for name in (second, "20200101T000000Z", "../ailleurs"):
            with pytest.raises(SystemExit):
                importer.restore(served, name)
        assert current(served).name == first


def test_data_of_1_0_0_is_served_at_once(data, monkeypatch):
    """La mise à jour n'attend pas l'import : même santé, mêmes réponses, et le nombre du classeur à null jusque-là."""
    monkeypatch.setenv("SOURCE_URL", "sample")
    importer.publish(data, NOW)
    client, old = TestClient(app), current(data)
    urls = [f"{API}/meta", f"{API}/museums?limit=200", f"{API}/museums/7511402", f"{API}/museums/{CONCARNEAU}/similar",
            f"{API}/compare?a=7511402&b=7510403", f"{API}/compare.csv?a=7511402&b=7510403"]
    after = {url: client.get(url).text for url in urls}
    file = old / "museums.json"
    raw = re.sub(rb',"workbook_total":(null|[0-9]+)', b"", file.read_bytes())
    file.write_bytes(raw)
    (old / "meta.json").write_text(json.dumps(meta(data) | {"files": meta(data)["files"] | {"museums.json": importer.digest(raw)}}))
    assert b"workbook_total" not in raw and meta(data)["format"] == 1
    health = client.get("/health")
    assert health.status_code == 200 and health.json()["data"]["snapshot"] == old.name
    for url, expected in after.items():
        answer = client.get(url)
        assert answer.status_code == 200 and answer.text == re.sub('"workbook_total":[0-9]+', '"workbook_total":null', expected)
    assert client.get(f"{API}/museums/7511402").json()["years"][1]["missing"] == {"reason": "no_row", "workbook": "number", "workbook_total": None}
    importer.publish(data, NOW + timedelta(days=7))
    assert client.get(f"{API}/museums/7511402").json()["years"][1]["missing"]["workbook_total"] == 505085
    assert importer.restore(data) == old.name and client.get(f"{API}/museums/7511402").status_code == 200


def test_older_format_is_not_restored(served):
    """Remis en service, il répondrait 503 : le retour refuse et garde l'instantané en place."""
    old = current(served).name
    importer.publish(served, NOW + timedelta(days=7))
    kept, file = current(served).name, served / old / "meta.json"
    file.write_text(json.dumps(json.loads(file.read_text()) | {"format": 0}))
    with pytest.raises(SystemExit, match="même forme"):
        importer.restore(served)
    assert current(served).name == kept and TestClient(app).get(f"{API}/museums").status_code == 200


def test_older_format_is_not_read(served):
    """Une version qui change la forme des fichiers demande un import, au lieu de répondre de travers."""
    file = served / "current/meta.json"
    file.write_text(json.dumps(meta(served) | {"format": 0}))
    client = TestClient(app)
    assert client.get("/health").json()["data"] is None and client.get(f"{API}/museums").status_code == 503
    importer.publish(served, NOW)
    assert client.get(f"{API}/museums").status_code == 200
