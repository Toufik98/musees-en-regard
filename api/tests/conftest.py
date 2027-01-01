"""Extrait complet du 31 décembre 2026 pour la lecture ; faux producteur sur la Bretagne pour l'import."""
import csv
import gzip
import hashlib
import io
import json
import threading
import time
from contextlib import suppress
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app import features, importer
from app.main import app

NOW = datetime(2026, 12, 31, 11, 0, tzinfo=UTC)
FOLDER = Path(__file__).with_name("reference")
REFERENCE = json.loads((FOLDER / "attendus.json").read_text())
API = "/api/v1"
CONCARNEAU, CARNAC, BREST, DINAN, MONTFORT = "2903901", "5603401", "2901901", "2205001", "3518801"
SMALL = {"rows": 400, "usable": 300, "catalogue": 40, "workbook": 40}


def sample(name: str) -> bytes:
    return gzip.decompress((Path(importer.__file__).parent / f"sample/{name}.csv.gz").read_bytes())


def catalogue() -> bytes:
    """Forme d'origine : séparateur « | », et des colonnes que l'import ne doit jamais garder."""
    rows = list(csv.DictReader(io.StringIO((FOLDER / "museofile_reduit.csv").read_text())))
    text = io.StringIO()
    writer = csv.DictWriter(text, [*rows[0], "Telephone", "Artiste"], delimiter="|")
    writer.writeheader()
    writer.writerows(row | {"Telephone": "TELEPHONE-SECRET", "Artiste": "ARTISTE-SECRET"} for row in rows)
    return ("\ufeff" + text.getvalue()).encode()


def workbook() -> bytes:
    """Classeur de même forme que l'original : trois feuilles, une colonne par année."""
    book, years = openpyxl.Workbook(), [str(year) for year in range(2001, 2017)]
    rows = list(csv.DictReader(io.StringIO((FOLDER / "historique.csv").read_text())))
    book.remove(book.active)
    for title, measure in (("FREQUENTATION TOTALE", "totale"), ("FREQ GRATUITE", "gratuite"), ("FREQ PAYANTE", "payante")):
        sheet, found = book.create_sheet(title), {}
        for row in rows:
            if row["mesure"] == measure:
                value = row["valeur"]
                found.setdefault(row["ref"], {})[row["annee"]] = int(value) if value.isdigit() else value or None
        sheet.append(["REF DU MUSEE", "NEW REGIONS", "NOM DU MUSEE", "VILLE", "Fréquentation", *years, None])
        for ref, values in found.items():
            sheet.append([ref, "", f"Nom {ref}", "", measure.title(), *map(values.get, years)])
    raw = io.BytesIO()
    book.save(raw)
    return raw.getvalue()


ORIGINALS = {"attendance": (FOLDER / "frequentation.csv").read_bytes(), "catalogue": catalogue(), "workbook": workbook()}


class Producer:
    """Même contrat que data.gouv.fr : une adresse stable qui renvoie vers le fichier, avec ETag et réponse 304."""

    def __init__(self):
        self.reset()
        names = {importer.RESOURCES[name]: name for name in ORIGINALS}
        producer = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                name = self.path.rsplit("/", 1)[-1]
                if name in names:
                    return self.reply(302, b"", Location=producer.target.format(names[name]))
                body = producer.files[name]
                producer.requests.append((name, self.headers.get("If-None-Match")))
                status = producer.failures.get(len(producer.requests), producer.failures.get(name, producer.failures.get("all", 200)))
                if status == "slow":
                    return self.trickle()
                etag = f'"{hashlib.md5(body).hexdigest()}"'
                if status == 200 and self.headers.get("If-None-Match") == etag:
                    return self.reply(304, b"", ETag=etag)
                cut = status == "cut"
                self.reply(200 if cut else status, body[:1000] if cut else body, length=len(body), ETag=etag,
                           **{"Last-Modified": producer.modified})

            def reply(self, status, body, length=0, **headers):
                self.send_response(status)
                for key, value in headers.items():
                    self.send_header(key, value)
                self.send_header("Content-Length", str(length))
                self.end_headers()
                self.wfile.write(body)

            def trickle(self):
                self.send_response(200)
                self.end_headers()
                with suppress(OSError):
                    for _ in range(100):
                        self.wfile.write(b"x")
                        time.sleep(0.05)

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}/r"
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()

    def reset(self) -> None:
        self.files, self.requests, self.failures, self.target = dict(ORIGINALS), [], {}, "/files/{}"
        self.modified = "Mon, 28 Dec 2026 18:03:48 GMT"

    def edit(self, before: str, after: str, name: str = "attendance") -> None:
        text = self.files[name].decode()
        assert before in text
        self.files[name] = text.replace(before, after).encode()


@pytest.fixture(scope="session")
def server():
    producer = Producer()
    yield producer
    producer.server.shutdown()
    producer.server.server_close()


def settings(monkeypatch, producer: Producer) -> None:
    monkeypatch.setenv("SOURCE_URL", producer.url)
    monkeypatch.setattr(importer, "MINIMUM", SMALL)
    monkeypatch.setattr(importer, "RETRY_AFTER", (0, 0))


@pytest.fixture
def producer(server, monkeypatch):
    server.reset()
    settings(monkeypatch, server)
    return server


@pytest.fixture
def data(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(features, "now", lambda: NOW)
    return tmp_path


@pytest.fixture(scope="session")
def imported(tmp_path_factory):
    """Un seul import de l'extrait complet pour tous les tests de lecture."""
    folder = tmp_path_factory.mktemp("data")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("SOURCE_URL", "sample")
        importer.publish(folder, NOW)
    return folder


@pytest.fixture
def client(imported, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(imported))
    monkeypatch.setattr(features, "now", lambda: NOW)
    return TestClient(app)


@pytest.fixture
def get(client):
    def read(path: str, status: int = 200, **params):
        answer = client.get(API + path, params={key.rstrip("_"): value for key, value in params.items()})
        assert answer.status_code == status, answer.text
        return answer.json()
    return read


@pytest.fixture
def year(get):
    def read(ref: str, number: int) -> dict:
        return next(found for found in get(f"/museums/{ref}")["years"] if found["year"] == number)
    return read
