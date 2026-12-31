"""Import : contrat du producteur, répétition, reprise, source abîmée, bascule et retour en arrière. C15."""
import gzip
import json
import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import pytest
from conftest import API, CONCARNEAU, NOW, ORIGINALS, settings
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
    "muséofile vide": whole("catalogue", b""), "muséofile abîmé": whole("catalogue", b"Identifiant|Ville\nM1|X\n"),
    "classeur abîmé": whole("workbook", b"PK\x03\x04"), "classeur vide": whole("workbook", b""),
}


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
