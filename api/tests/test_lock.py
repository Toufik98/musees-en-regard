"""Un seul import, une seule acceptation ou un seul retour en arrière à la fois, même lancés depuis deux conteneurs."""
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest
from conftest import NOW

from app import importer

SOURCE = "catalogue"


@pytest.fixture
def service(producer, data):
    importer.publish(data, NOW)
    importer.publish(data, NOW)
    producer.requests.clear()
    return data


def calls(producer) -> list:
    return producer.requests


HOLD = """import sys, time
from pathlib import Path
from app import importer
with importer.exclusive(Path(sys.argv[1])):
    print("pris", flush=True)
    time.sleep(60)
"""


@pytest.fixture
def other(service):
    """Un autre programme, comme l'import d'un autre conteneur, qui tient le verrou."""
    program = subprocess.Popen([sys.executable, "-c", HOLD, service], cwd=Path(importer.__file__).parents[1], stdout=subprocess.PIPE, text=True)
    assert program.stdout.readline() == "pris\n"
    yield program
    program.kill()
    program.wait()


def command(monkeypatch, *arguments: str) -> None:
    monkeypatch.setattr("sys.argv", ["importer", *arguments])
    importer.main()


def listing(folder: Path) -> list[str]:
    return sorted(f"{path.relative_to(folder)} {path.resolve().name}" for path in folder.rglob("*"))


@pytest.mark.parametrize("arguments", [[], ["--accept", SOURCE], ["--restore"], ["serveur"]], ids=" ".join)
def test_second_command_stops_at_once(arguments, service, other, producer, monkeypatch):
    """Code d'erreur 1 et message clair, sans rien demander au producteur ni rien changer."""
    if arguments == ["serveur"]:
        arguments, target = [], service / "20270101T000000Z.partial"
        target.mkdir()
        monkeypatch.setenv("SNAPSHOT", str(target))
    before, started = listing(service), time.monotonic()
    with pytest.raises(SystemExit, match="déjà en cours") as stopped:  # un texte : Python l'écrit et sort avec le code 1
        command(monkeypatch, *arguments)
    assert isinstance(stopped.value.code, str) and time.monotonic() - started < 1
    assert listing(service) == before and not calls(producer)


def test_lock_dies_with_its_program(service, other, monkeypatch):
    """Import tué, même par kill -9 : le suivant passe, sans rien à nettoyer à la main."""
    other.kill()
    other.wait()
    before = (service / "current").resolve()
    command(monkeypatch)
    assert (service / "current").resolve() != before


@pytest.mark.parametrize("on_server", [False, True], ids=["poste", "serveur"])
def test_lock_is_held_during_the_whole_import(on_server, service, monkeypatch):
    """Et l'instantané comparé est désigné une fois pour toutes : une bascule en cours de route n'en mélange pas deux."""
    seen, write = [], importer.write

    def watched(folder, previous, *more):
        with pytest.raises(SystemExit), importer.exclusive(service):
            pass
        seen.append(previous)
        return write(folder, previous, *more)
    monkeypatch.setattr(importer, "write", watched)
    if on_server:
        (service / "20270101T000000Z.partial").mkdir()
        monkeypatch.setenv("SNAPSHOT", str(service / "20270101T000000Z.partial"))
    before = (service / "current").resolve()
    command(monkeypatch)
    assert seen == [before] and before.name != "current"


def test_command_and_run_jobs_leave_each_other_alone(service, monkeypatch):
    """run-jobs efface les dossiers .partial et publie le sien hors du verrou : la commande n'y touche pas, et n'en crée pas."""
    theirs, left = service / "20270101T000000Z.partial", service / "20260101T000000000000Z.local"
    for folder in (theirs, left):  # dossier prêt à être publié par run-jobs ; reste d'une commande tuée
        folder.mkdir()
        (folder / "fichier").write_text("x")
    write = importer.write

    def spoiled(folder, *more):
        meta = write(folder, *more)
        assert (theirs / "fichier").exists()
        for partial in service.glob("*.partial"):  # le début de la tâche suivante de run-jobs
            shutil.rmtree(partial)
        return meta
    monkeypatch.setattr(importer, "write", spoiled)
    expected = files(service)
    command(monkeypatch)
    assert files(service) == expected and not left.exists()


def files(service: Path) -> set[str]:
    folder = (service / "current").resolve()
    return {str(path.relative_to(folder)) for path in folder.rglob("*")}
