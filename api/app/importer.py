"""Import des fichiers officiels dans un instantané neuf.

  python -m app.importer                    import
  python -m app.importer --accept SOURCE    import qui prend « attendance », « catalogue » ou « workbook » même si elle a beaucoup perdu
  python -m app.importer --restore [nom]    remet en service l'autre instantané gardé, après contrôle

SOURCE_URL : adresse des ressources de data.gouv.fr, ou « sample », l'extrait complet du 31 décembre 2026 livré dans l'image.
Une erreur laisse en service l'instantané précédent. Chaque instantané garde les sources réduites : une réponse 304 le
reconstruit à partir d'elles, avec les règles du moment. Seule exception : Muséofile ou le classeur en panne, qui complètent
la fréquentation, sont remplacés par leur copie en service ; la fréquentation avance.
"""
import csv
import fcntl
import gzip
import hashlib
import io
import json
import os
import resource
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from . import museums

# Forme des fichiers d'un instantané. À augmenter seulement si un champ change de sens ou disparaît : l'ancien n'est alors plus lu,
# et l'API répond 503 jusqu'à l'import. Un champ ajouté garde le numéro, et features.load lui donne une valeur par défaut.
FORMAT = 1
SOURCE = "https://www.data.gouv.fr/api/1/datasets/r"
SAMPLE = Path(__file__).with_name("sample")
SAMPLE_FILES = {"attendance": "Mon, 28 Dec 2026 18:03:48 GMT", "catalogue": "Mon, 28 Dec 2026 02:02:27 GMT",
                "workbook": "Tue, 20 Oct 2026 10:18:49 GMT"}
RESOURCES = {"attendance": "7708e380-e7f8-4b56-936a-5d2a262d852d", "catalogue": "5ccd6238-4fb0-4b2c-b14a-581909489320",
             "workbook": "4cf7f64a-a107-409b-afc9-06972425b1a5"}
# data.gouv.fr renvoie vers le fichier du ministère ou vers son propre dépôt ; aucun autre site n'est admis.
HOSTS = {"https://ministere-culture.s3.sbg.io.cloud.ovh.net", "https://static.data.gouv.fr"}
PARIS = ZoneInfo("Europe/Paris")
RETRY_AFTER = (5, 15)
MAX_BYTES = 20_000_000  # le plus gros fait 3,4 Mo
MAX_SECONDS = 300  # par source : une source lente ne prend pas le temps des autres
# Premier import, sans rien à comparer. Observé le 31 décembre 2026 : 12 292 lignes, 10 696 utilisables, 1 215 fiches Muséofile,
# 1 241 musées du classeur.
MINIMUM = {"rows": 12_000, "usable": 10_400, "catalogue": 1_150, "workbook": 1_200}
# Ensuite, perte admise face à la copie en service. Muséofile retire des fiches, parfois groupées : 18 musées cités par la fréquentation
# n'y sont plus, et jusqu'à 18 ont fermé dans une même année (2023). 5 % des 1 170 fiches qui ont un domaine en laissent passer 58, soit trois
# années comme celle-là ; une colonne vidée ou des identifiants réécrits en perdent bien plus. Le classeur, lui, est une archive figée.
MAX_LOSS_PERCENT = {"rows": 1, "usable": 1, "catalogue": 5, "workbook": 1}
MAX_YEAR_LOSS_PERCENT = 5


class Refused(ValueError):
    """Source bien formée, mais qui a trop perdu : --accept la prend quand même, le temps d'un import."""

    def __init__(self, source: str, text: str):
        super().__init__(f"{text}. Si le producteur a vraiment changé : --accept {source}")


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


# ------------------------------------------------------------------ téléchargement
def download(url: str, etag: str | None, deadline: float) -> tuple[bytes, dict] | None:
    """Contenu et provenance, ou None si le producteur répond 304. Trois essais si la panne semble passagère."""
    request = urllib.request.Request(url, headers={"User-Agent": "open-data-import/1.0"} | ({"If-None-Match": etag} if etag else {}))
    allowed = HOSTS | {"://".join(urlsplit(url)[:2])}
    for wait in (*RETRY_AFTER, None):
        if time.monotonic() > deadline:
            raise ValueError("import trop long")
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                if "://".join(urlsplit(response.url)[:2]) not in allowed:
                    raise ValueError(f"redirection vers un autre site : {urlsplit(response.url).netloc}")
                raw, expected = bytearray(), response.headers.get("Content-Length")
                while chunk := response.read1(65536):  # read attendrait tout le fichier, sans regarder l'heure
                    raw += chunk
                    if len(raw) > MAX_BYTES:
                        raise ValueError("fichier trop grand")
                    if time.monotonic() > deadline:
                        raise ValueError("téléchargement trop long")
                if expected and int(expected) != len(raw):
                    raise OSError("téléchargement incomplet")
                return bytes(raw), {"etag": response.headers.get("ETag"), "last_modified": response.headers.get("Last-Modified")}
        except (OSError, HTTPException) as error:
            code = getattr(error, "code", None)
            if code == 304 and etag:
                return None
            if wait is None or code and code < 500 and code != 429:
                raise
            time.sleep(wait)


# ------------------------------------------------------------------ réduction dès la réception
def write_csv(header: list[str], rows) -> bytes:
    text = io.StringIO()
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return text.getvalue().encode()


def reduce_catalogue(raw: bytes) -> bytes:
    """Muséofile sans téléphone, adresse ni textes libres, qui nomment des personnes : ils ne sont jamais écrits."""
    columns = ["Identifiant", "Ville", "Domaine_thematique"]
    return write_csv(columns, ([row[column] for column in columns] for row in museums.read(raw, columns, "|")))


def reduce_workbook(raw: bytes) -> bytes:
    """Classeur 2001-2016 : nom d'époque et valeur totale de 2014 à 2016, codes gardés tels quels."""
    from openpyxl import load_workbook  # seulement ici : l'API n'en a pas besoin
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > 5 * MAX_BYTES:
                raise ValueError("classeur trop grand une fois ouvert")
        rows = load_workbook(io.BytesIO(raw), read_only=True).worksheets[0].iter_rows(values_only=True)
        header = [str(cell) for cell in next(rows)]
        places = [header.index(name) for name in ("REF DU MUSEE", "NOM DU MUSEE", *museums.WORKBOOK_YEARS)]
        cells = ([("" if row[place] is None else str(row[place]).strip()) for place in places] for row in rows)
        return write_csv(["ref", "name", *museums.WORKBOOK_YEARS], ([ref.zfill(7), *rest] for ref, *rest in cells if ref))
    except (zipfile.BadZipFile, KeyError, IndexError, StopIteration) as error:
        raise ValueError(f"classeur illisible : {error!r}") from error


REDUCE = {"attendance": lambda raw: raw, "catalogue": reduce_catalogue, "workbook": reduce_workbook}


def in_service(name: str, previous: Path, before: dict) -> tuple[bytes, dict] | None:
    """Source réduite de l'instantané en service et sa provenance, si elle est intacte."""
    if name not in before.get("sources", {}):
        return None
    try:
        raw = gzip.decompress((previous / f"sources/{name}.csv.gz").read_bytes())
    except (OSError, EOFError, zlib.error):
        return None
    # Un instantané plus ancien n'a pas de date par source. Son import les avait toutes vérifiées : sa date en tient lieu.
    known = {"checked_at": before["checked_at"]} | before["sources"][name]
    return (raw, known) if digest(raw) == known["sha256"] else None


def fetch(name: str, previous: Path, before: dict, now: datetime, deadline: float) -> tuple[bytes, dict]:
    """Source réduite et sa provenance. Sans changement chez le producteur, celle de l'instantané en service."""
    base, seen = os.environ.get("SOURCE_URL") or SOURCE, now.isoformat(timespec="seconds")
    if base == "sample":
        raw = gzip.decompress((SAMPLE / f"{name}.csv.gz").read_bytes())
        return raw, {"etag": None, "last_modified": SAMPLE_FILES[name], "fetched_at": seen, "checked_at": seen, "sha256": digest(raw)}
    kept, known = in_service(name, previous, before) or (b"", None)  # copie abîmée : on retélécharge
    received = download(f"{base}/{RESOURCES[name]}", known and known["etag"], deadline)
    if received is None:
        return kept, known | {"checked_at": seen}
    raw = REDUCE[name](received[0])
    return raw, received[1] | {"fetched_at": seen, "checked_at": seen, "sha256": digest(raw)}


def published(source: dict) -> str | None:
    return source["last_modified"] and parsedate_to_datetime(source["last_modified"]).isoformat()


def fetch_secondary(name: str, previous: Path, before: dict, now: datetime, deadline: float, accepted: bool) -> tuple[bytes, dict]:
    """Muséofile ou le classeur, qui complètent la fréquentation. En panne, la copie en service est reprise avec son ETag
    et ses dates : le passage suivant redemande donc le fichier."""
    kept = in_service(name, previous, before)
    try:
        raw, source = fetch(name, previous, before, now, deadline)
        enough(name, name, len({row[0] for row in csv.reader(io.StringIO(raw.decode()))}) - 1, before, accepted)  # identifiants, sans l'en-tête
        if kept and not accepted:
            still_filled(name, raw, kept[0])
        published(source)  # une date illisible rend aussi le fichier mauvais
        return raw, source
    except Exception as error:
        if not kept:
            raise
        print(f"source « {name} » du producteur inutilisable ({type(error).__name__} : {' '.join(str(error).split())[:250]}) : copie du "
              f"{published(kept[1])} gardée, vérifiée pour la dernière fois le {kept[1]['checked_at']}, nouvel essai au prochain passage",
              file=sys.stderr)
        return kept


# ------------------------------------------------------------------ contrôle
def enough(source: str, key: str, count: int, before: dict, accepted: bool) -> None:
    """Compte à l'instantané en service, ou au minimum s'il n'y en a pas. --accept lève la comparaison, pas un fichier sans rien."""
    least = 1 if before else MINIMUM[key]
    if count < least:
        raise ValueError(f"fichier incomplet : {count} pour « {key} », au moins {least} attendus")
    if before and not accepted and 100 * count < (100 - MAX_LOSS_PERCENT[key]) * before[key]:
        raise Refused(source, f"perte anormale : {count} pour « {key} », contre {before[key]} dans l'instantané en service")


def still_filled(name: str, raw: bytes, kept: bytes) -> None:
    """Un fichier bien formé peut être vidé : ce que la copie en service remplit doit le rester, colonne par colonne."""
    def filled(content: bytes) -> dict[str, set[str]]:
        header, *rows = csv.reader(io.StringIO(content.decode()))
        return {column: {row[0] for row in rows if row[place].strip()} for place, column in enumerate(header)}

    new = filled(raw)
    for column, known in filled(kept).items():
        if 100 * len(known & new[column]) < (100 - MAX_LOSS_PERCENT[name]) * len(known):
            raise Refused(name, f"valeurs perdues : {len(known & new[column])} remplies pour « {column} » sur les {len(known)} en service")


def check(summary: dict, before: dict, accepted: bool) -> None:
    """Refuse une fréquentation incomplète, ou qui a perdu des lignes ou des valeurs depuis l'instantané en service."""
    for key in ("rows", "usable"):
        enough("attendance", key, summary[key], before, accepted)
    rows = {year["year"]: year["rows"] for year in summary["coverage"]}
    for year in () if accepted else before.get("coverage", ()):
        if 100 * rows.get(year["year"], 0) < (100 - MAX_YEAR_LOSS_PERCENT) * year["rows"]:
            raise Refused("attendance", f"perte anormale : {rows.get(year['year'], 0)} lignes en {year['year']}, "
                          f"contre {year['rows']} dans l'instantané en service")


def write(folder: Path, previous: Path, now: datetime, accepted: str | None = None) -> dict:
    source = os.environ.get("SOURCE_URL") or SOURCE
    meta_file = previous / "meta.json"
    before = json.loads(meta_file.read_text()) if meta_file.exists() else {}
    if (before.get("format"), before.get("source")) != (FORMAT, source):
        before = {}  # autre forme ou autre source : rien à comparer ni à reprendre
    raws, sources, files = {}, {}, {}
    for name in RESOURCES:
        asked = name, previous, before, now, time.monotonic() + MAX_SECONDS
        raws[name], sources[name] = fetch(*asked) if name == "attendance" else fetch_secondary(*asked, accepted == name)
    found, summary = museums.build(raws["attendance"], raws["catalogue"], raws["workbook"], now.astimezone(PARIS).year)
    check(summary, before, accepted == "attendance")

    def save(path: str, raw: bytes) -> None:
        (folder / path).parent.mkdir(exist_ok=True)
        (folder / path).write_bytes(raw)
        files[path] = digest(raw)

    for name, raw in raws.items():
        save(f"sources/{name}.csv.gz", gzip.compress(raw, 6, mtime=0))
    save("museums.json", dump(found))
    for entry in sources.values():
        entry["published_at"] = published(entry)
    meta = {"format": FORMAT, "checked_at": now.astimezone(UTC).isoformat(timespec="seconds"), "sample": source == "sample", "source": source,
            **summary, "sources": sources, "files": files}
    (folder / "meta.json").write_bytes(dump(meta))
    return meta


def dump(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


# ------------------------------------------------------------------ publication
@contextmanager
def exclusive(data: Path) -> Iterator[None]:
    """Un seul import ou retour en arrière à la fois ; le suivant s'arrête aussitôt. Le fichier est dans le volume, donc commun à tous
    les conteneurs ; le verrou appartient au programme, et disparaît avec lui même s'il est tué."""
    with open(data / ".lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("Un autre import ou retour en arrière est déjà en cours : rien n'a changé. À relancer quand il sera fini.") from None
        yield


def publish(data: Path, now: datetime, accepted: str | None = None) -> dict:
    """Commande lancée à la main : même bascule que run-jobs. Il prépare et publie ses dossiers .partial hors du verrou :
    ceux d'ici ont un autre nom, pour qu'aucun n'efface ceux de l'autre."""
    with exclusive(data):
        name = f"{datetime.now(UTC):%Y%m%dT%H%M%S%f}Z"
        for left in data.glob("*.local"):
            shutil.rmtree(left)
        partial = data / f"{name}.local"
        partial.mkdir()
        try:
            meta = write(partial, (data / "current").resolve(), now, accepted)
        except BaseException:
            shutil.rmtree(partial)
            raise
        os.sync()
        partial.rename(data / name)
        activate(data, name)
        for old in sorted(data.glob("[0-9]*Z"))[:-2]:
            shutil.rmtree(old)
    return meta


def activate(data: Path, name: str) -> None:
    """Remplace le lien current d'un seul coup."""
    following = data / ".next.local"  # run-jobs a le sien, .next
    following.unlink(missing_ok=True)
    following.symlink_to(name)
    following.replace(data / "current")


def restore(data: Path, name: str | None = None) -> str:
    """Remet en service un instantané gardé, si chacun de ses fichiers correspond à son empreinte."""
    with exclusive(data):
        others = [folder.name for folder in sorted(data.glob("[0-9]*Z")) if folder != (data / "current").resolve()]
        name = name or (others[-1] if others else "")
        if name not in others:
            raise SystemExit(f"Aucun autre instantané de ce nom. Disponibles : {', '.join(others) or 'aucun'}")
        meta = json.loads((data / name / "meta.json").read_text())
        if meta.get("format") != FORMAT:
            raise SystemExit(f"{name} : écrit par une version qui n'a pas la même forme de données, à remettre avec elle. Rien n'a changé")
        for path, expected in meta["files"].items():
            file = data / name / path
            if not file.exists() or digest(file.read_bytes()) != expected:
                raise SystemExit(f"{name} : {path} absent ou altéré, rien n'a changé")
        activate(data, name)
    return name


def main() -> None:
    started, now = time.monotonic(), datetime.now(UTC)
    data = Path(os.environ.get("DATA_DIR", "/data"))
    if sys.argv[1:2] == ["--restore"]:
        print(f"{restore(data, *sys.argv[2:3])} : en service")
        return
    accepted = None
    if sys.argv[1:2] == ["--accept"]:
        if len(sys.argv) != 3 or sys.argv[2] not in RESOURCES:
            raise SystemExit(f"Une seule source à la fois : --accept {' ou --accept '.join(RESOURCES)}")
        accepted = sys.argv[2]
    elif sys.argv[1:]:
        raise SystemExit(f"Commande inconnue : {' '.join(sys.argv[1:])}. Sans option, l'import ; sinon --accept SOURCE ou --restore [nom].")
    target = os.environ.get("SNAPSHOT")
    if target:  # run-jobs fournit le dossier et bascule lui-même
        with exclusive(data):
            meta = write(Path(target), (data / "current").resolve(), now, accepted)
    else:
        meta = publish(data, now, accepted)
    downloaded = [name for name, entry in meta["sources"].items() if entry["fetched_at"] == now.isoformat(timespec="seconds") and not meta["sample"]]
    print(json.dumps({key: meta[key] for key in ("museums", "rows", "usable", "groupings", "names_to_review", "checked_at")} | {
        "downloaded": downloaded, "last_checks": {name: entry["checked_at"] for name, entry in meta["sources"].items()}, "seconds": round(time.monotonic() - started, 1),
        "peak_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024}))


if __name__ == "__main__":
    main()
